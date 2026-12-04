import { Icon } from '../../../../shared/icon/icon';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { Loader } from '../../../../shared/loader/loader';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { catchError, map, of, switchMap } from 'rxjs';
import { apiError, fieldErrors } from '../../../../core/api';
import { BibliographyApi, BibliographyDraft } from '../../../../core/bibliography-api';
import { BibliografiaBorrador } from '../../../../shared/bibliografia/bibliografia-borrador';
import {
  CompetitionAccessType,
  CompetitionsApi,
  PenaltyRule,
} from '../../../../core/competitions-api';
import { ProblemsApi, problemsError } from '../../../../core/problems-api';
import { CoachGroup, TeamsApi } from '../../../../core/teams-api';
import { positiveId } from '../../../../core/team-api';
import {
  ICPC_SCORE,
  IOI_SCORE,
  PickedProblem,
  toAssignItems,
} from '../../../../shared/problem-picker/picked-problems';
import { ProblemPicker } from '../../../../shared/problem-picker/problem-picker';
import { SiteFooter } from '../../../../shared/site-footer/site-footer';
import {
  ACCESS_KEY_MAX_BYTES,
  accessKeyValidator,
  buildCreateRequest,
  descriptionValidator,
  durationValidator,
  freezeValidator,
  nameValidator,
  requiredTrimmed,
} from '../concurso-form';

const NO_DRAFTS: BibliographyDraft[] = [];

/** Backend field name (`errors` map of the 400 response) to the form control that shows it. */
const BACKEND_FIELDS: Record<string, string> = {
  teamId: 'teamId',
  eventName: 'eventName',
  description: 'description',
  accessType: 'accessType',
  accessKey: 'accessKey',
  penaltyRule: 'penaltyRule',
  scoreboardFreezeMinutes: 'freezeMinutes',
  startsAt: 'startDate',
  endsAt: 'durationMinutes',
};

const MESSAGES: Record<string, Record<string, string>> = {
  teamId: { required: 'Selecciona el grupo del concurso' },
  eventName: {
    required: 'El nombre es obligatorio y debe tener como máximo 150 caracteres',
    maxlength: 'El nombre es obligatorio y debe tener como máximo 150 caracteres',
  },
  description: { maxlength: 'La descripción debe tener como máximo 500 caracteres' },
  accessKey: {
    required: 'La clave de acceso es obligatoria para un concurso privado',
    maxbytes: `La clave de acceso no puede superar ${ACCESS_KEY_MAX_BYTES} bytes`,
  },
  startDate: { required: 'La fecha de inicio es obligatoria' },
  startTime: {
    required: 'La hora de inicio es obligatoria',
    pattern: 'Indica la hora de inicio con el formato HH:mm',
  },
  durationMinutes: { duration: 'La duración debe ser un entero de al menos 1 minuto' },
};

@Component({
  selector: 'app-concurso-nuevo',
  imports: [Icon, 
    Loader,
    SiteFooter,
    RouterLink,
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    ProblemPicker,
    BibliografiaBorrador,
  ],
  templateUrl: './concurso-nuevo.html',
  styleUrl: './concurso-nuevo.css',
})
export class ConcursoNuevo implements OnInit {
  private readonly api = inject(CompetitionsApi);
  private readonly teamsApi = inject(TeamsApi);
  private readonly problemsApi = inject(ProblemsApi);
  private readonly bibliographyApi = inject(BibliographyApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = new FormGroup({
    teamId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    eventName: new FormControl('', { nonNullable: true, validators: [nameValidator] }),
    description: new FormControl('', { nonNullable: true, validators: [descriptionValidator] }),
    accessType: new FormControl<CompetitionAccessType>('PUBLICO_GRUPO', { nonNullable: true }),
    accessKey: new FormControl('', { nonNullable: true, validators: [accessKeyValidator] }),
    penaltyRule: new FormControl<PenaltyRule>('ICPC_20_MIN', { nonNullable: true }),
    startDate: new FormControl<Date | null>(null, { validators: [Validators.required] }),
    startTime: new FormControl('', {
      nonNullable: true,
      validators: [requiredTrimmed, Validators.pattern(/^\d{2}:\d{2}$/)],
    }),
    durationMinutes: new FormControl<number | null>(null, { validators: [durationValidator] }),
    freezeMinutes: new FormControl<number | null>(null, { validators: [freezeValidator] }),
  });

  /** Problems chosen in the picker; assigned to the contest right after it is created. Optional. */
  readonly picked = signal<PickedProblem[]>([]);
  /** Additional bibliography chosen per catalog problem; saved once the problems are assigned. */
  readonly bibliography = signal<Record<number, BibliographyDraft[]>>({});
  /** Set when the contest was created but some links could not be saved: the form must not create it again. */
  protected readonly unsaved = signal<{ name: string; teamId: number; links: string[] } | null>(null);
  /** Points a new problem starts with: 1 per problem in ICPC contests, 100 in IOI ones. */
  protected readonly defaultScore = toSignal(
    this.form.controls.penaltyRule.valueChanges.pipe(
      map((rule) => (rule === 'IOI_POINTS' ? IOI_SCORE : ICPC_SCORE)),
    ),
    { initialValue: ICPC_SCORE },
  );

  protected readonly teams = signal<CoachGroup[]>([]);
  protected readonly loadingTeams = signal(false);
  protected readonly teamsError = signal('');
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  /** Backend errors for fields this form does not have (for example `body`). */
  protected readonly otherErrors = signal<[string, string][]>([]);

  constructor() {
    const controls = this.form.controls;
    // Rules that depend on another field are re-evaluated when that field changes.
    controls.accessType.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => controls.accessKey.updateValueAndValidity());
    controls.durationMinutes.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe(() => controls.freezeMinutes.updateValueAndValidity());
    // `endsAt` is derived from the start and the duration: editing the start clears its backend error.
    const clearEnd = () => {
      if (controls.durationMinutes.hasError('backend'))
        controls.durationMinutes.updateValueAndValidity();
    };
    controls.startDate.valueChanges.pipe(takeUntilDestroyed()).subscribe(clearEnd);
    controls.startTime.valueChanges.pipe(takeUntilDestroyed()).subscribe(clearEnd);
  }

  ngOnInit() {
    this.loadTeams();
  }

  protected loadTeams() {
    this.loadingTeams.set(true);
    this.teamsError.set('');
    this.teamsApi
      .loadMine()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (groups) => {
          // Only the coach's published groups: contests are not created for drafts.
          const available = groups.filter(
            (group): group is CoachGroup => 'activeMembers' in group && group.status !== 'BORRADOR',
          );
          this.teams.set(available);
          this.loadingTeams.set(false);
          const requested = positiveId(this.route.snapshot.queryParamMap.get('teamId'));
          const initial =
            available.find((group) => group.groupId === requested) ??
            (available.length === 1 ? available[0] : undefined);
          if (initial && !this.form.controls.teamId.value)
            this.form.controls.teamId.setValue(String(initial.groupId));
        },
        error: () => {
          this.loadingTeams.set(false);
          this.teamsError.set('No se pudieron cargar tus grupos. Reintenta la consulta.');
        },
      });
  }

  protected draftsOf(problemId: number): BibliographyDraft[] {
    return this.bibliography()[problemId] ?? NO_DRAFTS;
  }

  protected setDrafts(problemId: number, drafts: BibliographyDraft[]) {
    this.bibliography.update((all) => ({ ...all, [problemId]: drafts }));
  }

  /** Message of the first error of a control: the backend's when it rejected the field. */
  protected message(name: keyof ConcursoNuevo['form']['controls']): string {
    const errors = this.form.controls[name].errors;
    if (!errors) return '';
    if (typeof errors['backend'] === 'string') return errors['backend'];
    if (name === 'freezeMinutes') {
      const duration = this.form.controls.durationMinutes.value;
      return Number.isInteger(duration) && (duration as number) >= 1
        ? `Debe ser un entero entre 0 y la duración del concurso (${duration} minutos)`
        : 'Debe ser un entero de 0 o más';
    }
    return MESSAGES[name]?.[Object.keys(errors)[0]] ?? 'Revisa este campo';
  }

  protected submit() {
    if (this.saving() || this.unsaved()) return;
    this.otherErrors.set([]);
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.error.set('Revisa los campos marcados antes de crear el concurso.');
      return;
    }
    this.error.set('');
    this.saving.set(true);
    const request = buildCreateRequest(this.form.getRawValue());
    const rows = this.picked();
    const drafts = this.bibliography();
    const withBibliography = rows.some((row) => drafts[row.problem.id]?.length);
    this.api
      .create(request)
      .pipe(
        // The contest exists once created: a failing assignment must not turn into a failed creation.
        switchMap((created) =>
          rows.length === 0
            ? of({ created, assignmentError: null, unsavedLinks: [] as string[] })
            : this.problemsApi
                .assign({ competitionId: created.id, problems: toAssignItems(rows) })
                .pipe(
                  switchMap((response) => this.bibliographyApi.saveDrafts(response.assigned ?? [], drafts)),
                  map((unsavedLinks) => ({ created, assignmentError: null, unsavedLinks })),
                  catchError((e: unknown) =>
                    of({
                      created,
                      assignmentError: withBibliography
                        ? `${problemsError(e)} La bibliografía tampoco se guardó.`
                        : problemsError(e),
                      unsavedLinks: [] as string[],
                    }),
                  ),
                ),
        ),
      )
      .subscribe({
        next: ({ created, assignmentError, unsavedLinks }) => {
          this.saving.set(false);
          if (unsavedLinks.length) {
            this.unsaved.set({ name: request.eventName, teamId: request.teamId, links: unsavedLinks });
            return;
          }
          void this.router.navigate(['/coach/concursos'], {
            queryParams: { teamId: request.teamId },
            state: {
              created: { id: created.id, name: request.eventName },
              ...(assignmentError ? { assignmentError } : {}),
            },
          });
        },
        error: (e: unknown) => {
          this.saving.set(false);
          this.error.set(apiError(e));
          const others: [string, string][] = [];
          for (const [field, text] of Object.entries(fieldErrors(e))) {
            const name = BACKEND_FIELDS[field];
            const control = name ? this.form.get(name) : null;
            if (control) {
              control.setErrors({ backend: text });
              control.markAsTouched();
            } else others.push([field, text]);
          }
          this.otherErrors.set(others);
        },
      });
  }
}
