import { Loader } from '../../../shared/loader/loader';
import { KlTableStyles } from '../../../shared/table/table-styles';
import { KlScoreboard } from '../../../shared/scoreboard/scoreboard';
import { ContestKeyForm } from '../contest-key-form/contest-key-form';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  BehaviorSubject, Observable, catchError, combineLatest, distinctUntilChanged, forkJoin, map, of,
  switchMap, tap, throwError,
} from 'rxjs';
import { apiError, apiErrorCode } from '../../../core/api';
import { BibliographyApi, BibliographyEntry } from '../../../core/bibliography-api';
import { BibliografiaEnlaces } from '../../../shared/bibliografia/bibliografia-enlaces';
import { CompetitionsApi, ContestListItem, Scoreboard } from '../../../core/competitions-api';
import { TeamApi, positiveId } from '../../../core/team-api';
import { AssignedProblem, TeamsApi } from '../../../core/teams-api';
import { submitUrl } from '../../../core/problem-links';
import { VerificarCodeforces } from '../../practicante/problemas-asignados/components/verificar-codeforces/verificar-codeforces';
import {
  ActiveTeam, PROBLEM_BADGE, PROBLEM_LABEL, ProblemStatus, STATUS_BADGE, STATUS_LABEL, activeTeams,
  durationMinutes, formatCountdown, formatDateTime, formatDuration, injectNow, penaltyLabel,
  problemStatus, registrationMessage,
} from '../concursos-model';

export type ContestTab = 'problemas' | 'clasificacion' | 'grupo' | 'progreso';
export const CONTEST_TABS: { id: ContestTab; label: string }[] = [
  { id: 'problemas', label: 'Problemas' },
  { id: 'clasificacion', label: 'Clasificación' },
  { id: 'grupo', label: 'Grupo' },
  { id: 'progreso', label: 'Mi progreso' },
];

type PageState = 'loading' | 'ready' | 'denied' | 'locked' | 'error';
type PageResult =
  | { kind: 'denied' }
  | { kind: 'locked'; team: ActiveTeam; competition: ContestListItem }
  | { kind: 'ready'; team: ActiveTeam; competition: ContestListItem; items: AssignedProblem[] };

const LANGUAGES = ['C++17', 'Python 3.11', 'Java 17', 'JavaScript (Node 20)', 'Kotlin'];

/** `/concursos/:teamId/:competitionId`: Codeforces-style contest page (problems, standings, group, progress). */
@Component({
  selector: 'app-concurso-detalle',
  imports: [Loader, KlTableStyles, KlScoreboard, ContestKeyForm, VerificarCodeforces, RouterLink, ReactiveFormsModule, CdkTrapFocus, BibliografiaEnlaces],
  templateUrl: './concurso-detalle.html',
  host: { class: 'block' },
})
export class ConcursoDetalle {
  private readonly route = inject(ActivatedRoute);
  private readonly teamsApi = inject(TeamsApi);
  private readonly teamApi = inject(TeamApi);
  private readonly competitionsApi = inject(CompetitionsApi);
  private readonly bibliographyApi = inject(BibliographyApi);
  /** Additional bibliography by assigned problem. */
  protected readonly bibliography = signal<Record<number, BibliographyEntry[]>>({});
  protected readonly bibliographyFailed = signal(false);
  private bibliographyRequest = 0;
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload$ = new BehaviorSubject<void>(undefined);
  protected readonly now = injectNow(1000);

  protected readonly state = signal<PageState>('loading');
  protected readonly team = signal<ActiveTeam | null>(null);
  protected readonly competition = signal<ContestListItem | null>(null);
  protected readonly items = signal<AssignedProblem[]>([]);

  protected readonly standings = signal<Scoreboard | null>(null);
  protected readonly standingsState = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly myUserId = signal<number | null>(null);

  protected readonly message = signal('');
  protected readonly registering = signal<AssignedProblem | null>(null);
  protected readonly saving = signal(false);
  protected readonly registerError = signal('');
  protected readonly languages = LANGUAGES;
  protected readonly form = new FormGroup({
    language: new FormControl(LANGUAGES[0], { nonNullable: true, validators: [Validators.required] }),
    evidenceUrl: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500), Validators.pattern(/^(https?:\/\/\S+)?$/)],
    }),
  });

  protected readonly tabs = CONTEST_TABS;
  private readonly tabParam = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('tab'))), {
    initialValue: null,
  });
  protected readonly tab = computed<ContestTab>(
    () => CONTEST_TABS.find((entry) => entry.id === this.tabParam())?.id ?? 'problemas',
  );

  protected readonly statusLabel = STATUS_LABEL;
  protected readonly statusBadge = STATUS_BADGE;
  protected readonly problemLabel = PROBLEM_LABEL;
  protected readonly problemBadge = PROBLEM_BADGE;
  protected readonly formatDateTime = formatDateTime;

  /** Balloon colors the backend chose, by problem letter (read from the standings). */
  private readonly balloons = computed(
    () => new Map((this.standings()?.problems ?? []).map((problem) => [problem.letter, problem.balloonColor])),
  );

  protected balloonOf(item: AssignedProblem): string {
    const own = (item as { balloonColor?: string }).balloonColor;
    return own || this.balloons().get(item.letter) || '#94a3b8';
  }

  protected readonly problems = computed(() =>
    this.items()
      .map((item) => ({
        item,
        status: problemStatus(item),
        submit: submitUrl(item.problem),
      }))
      .sort((a, b) => a.item.letter.localeCompare(b.item.letter, 'es', { numeric: true })),
  );

  protected readonly progress = computed(() => {
    const counts: Record<ProblemStatus, number> = { RESUELTO: 0, PENDIENTE: 0, EN_PROGRESO: 0, SIN_INTENTOS: 0 };
    for (const item of this.items()) counts[problemStatus(item)]++;
    const total = Math.max(this.competition()?.problemsCount ?? 0, this.items().length);
    return { counts, total, percent: total ? Math.round((counts.RESUELTO / total) * 100) : 0 };
  });

  protected readonly duration = computed(() => {
    const competition = this.competition();
    return competition ? formatDuration(durationMinutes(competition.startsAt, competition.endsAt)) : '—';
  });

  /** "Empieza en …" / "Termina en …"; at zero it asks to reload, since reading the contest moves its status. */
  protected readonly countdown = computed(() => {
    const competition = this.competition();
    if (!competition || competition.status === 'FINALIZADA') return '';
    const scheduled = competition.status === 'PROGRAMADA';
    const target = Date.parse(scheduled ? competition.startsAt : competition.endsAt);
    if (Number.isNaN(target)) return '';
    const left = target - this.now();
    if (left <= 0) {
      return `Ya es la hora de ${scheduled ? 'inicio' : 'cierre'}: recarga la página para ver el estado`;
    }
    return `${scheduled ? 'Empieza en' : 'Termina en'} ${formatCountdown(left, true)}`;
  });

  protected readonly penalty = computed(() => penaltyLabel(this.standings()?.penaltyRule));
  protected readonly isIoi = computed(() => this.standings()?.penaltyRule === 'IOI_POINTS');
  protected readonly status = computed(() => this.competition()?.status ?? null);

  /** Why "Registrar envío" is unavailable for a problem, or `null` when it can be registered. */
  protected registerBlock(status: ProblemStatus): string | null {
    if (status === 'RESUELTO') return 'Ya resolviste este problema';
    if (this.status() === 'FINALIZADA') return 'El concurso finalizó: ya no se registran envíos';
    return this.status() === 'PROGRAMADA' ? 'Disponible cuando empiece el concurso' : null;
  }

  /**
   * Why Codeforces cannot be checked, or `null` when it can; a solved problem may be verified again, and so may a
   * finished contest (the server only counts submissions made between its start and end).
   */
  protected readonly verifyBlock = computed(() =>
    this.status() === 'PROGRAMADA' ? 'Disponible cuando empiece el concurso' : null,
  );

  protected readonly teamId = computed(() => this.team()?.groupId ?? null);

  constructor() {
    combineLatest([
      this.route.paramMap.pipe(
        map((params) => ({
          teamId: positiveId(params.get('teamId')),
          competitionId: positiveId(params.get('competitionId')),
        })),
        distinctUntilChanged((a, b) => a.teamId === b.teamId && a.competitionId === b.competitionId),
      ),
      this.reload$,
    ])
      .pipe(
        tap(() => {
          this.state.set('loading');
          this.message.set('');
        }),
        switchMap(([ids]) =>
          this.loadPage(ids.teamId, ids.competitionId).pipe(
            catchError(() => of(null)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (!result) return this.state.set('error');
        if (result.kind === 'denied') return this.state.set('denied');
        this.team.set(result.team);
        this.competition.set(result.competition);
        if (result.kind === 'locked') {
          this.items.set([]);
          return this.state.set('locked');
        }
        this.items.set(result.items);
        this.state.set('ready');
        this.loadBibliography();
        this.loadStandings();
      });
  }

  protected retry() {
    this.reload$.next();
  }

  protected loadBibliography() {
    const competition = this.competition();
    if (!competition) return;
    const current = ++this.bibliographyRequest;
    this.bibliography.set({});
    this.bibliographyFailed.set(false);
    this.bibliographyApi
      .forCompetition(competition.competitionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (body) => {
          if (current !== this.bibliographyRequest) return;
          this.bibliography.set(
            Object.fromEntries((body.items ?? []).map((item) => [item.competitionProblemId, item.entries])),
          );
        },
        error: () => {
          if (current === this.bibliographyRequest) this.bibliographyFailed.set(true);
        },
      });
  }

  protected loadStandings() {
    const competition = this.competition();
    const teamId = this.teamId();
    if (!competition || !teamId) return;
    // Keep the table on screen while a refresh is in flight.
    if (!this.standings()) this.standingsState.set('loading');
    forkJoin({
      standings: this.competitionsApi.standings(competition.competitionId),
      userId: this.teamApi.progress(teamId).pipe(
        map((progress) => progress.userId as number | null),
        catchError(() => of(null)),
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ standings, userId }) => {
          this.standings.set(standings);
          this.myUserId.set(userId);
          this.standingsState.set('ready');
        },
        error: (e: unknown) => {
          if (apiErrorCode(e) === 'CONTEST_KEY_REQUIRED') this.state.set('locked');
          else this.standingsState.set('error');
        },
      });
  }

  protected openRegister(item: AssignedProblem) {
    this.form.reset({ language: LANGUAGES[0], evidenceUrl: '' });
    this.registerError.set('');
    this.registering.set(item);
  }

  protected closeRegister() {
    if (!this.saving()) this.registering.set(null);
  }

  protected register() {
    const item = this.registering();
    const teamId = this.teamId();
    if (!item || !teamId || this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const { language, evidenceUrl } = this.form.getRawValue();
    this.saving.set(true);
    this.registerError.set('');
    this.teamApi
      .register(teamId, item.competitionProblemId, { language, evidenceUrl: evidenceUrl.trim() || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.registering.set(null);
          this.refreshStatuses(item);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          if (apiErrorCode(error) === 'CONTEST_KEY_REQUIRED') {
            this.registering.set(null);
            this.state.set('locked');
            return;
          }
          this.registerError.set(
            error instanceof HttpErrorResponse ? apiError(error) : 'No se pudo registrar el envío.',
          );
        },
      });
  }

  /** The verification may have stored attempts: re-reads them without replacing the screen. */
  protected refreshAfterVerification() {
    const competition = this.competition();
    const teamId = this.teamId();
    if (!competition || !teamId) return;
    this.teamsApi
      .assignedProblems(teamId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) =>
          this.items.set(response.items.filter((item) => item.competition.id === competition.competitionId)),
        error: () => this.message.set('No pudimos actualizar tus estados.'),
      });
    this.loadStandings();
  }

  /**
   * Re-reads my statuses (and the standings) after registering `registered`; the banner reports the
   * status the problem actually has after the refresh, so it never contradicts the table.
   */
  private refreshStatuses(registered: AssignedProblem) {
    const competition = this.competition();
    const teamId = this.teamId();
    if (!competition || !teamId) return;
    this.teamsApi
      .assignedProblems(teamId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const items = response.items.filter((item) => item.competition.id === competition.competitionId);
          this.items.set(items);
          const current = items.find((item) => item.competitionProblemId === registered.competitionProblemId);
          this.message.set(registrationMessage(registered.letter, current ? problemStatus(current) : null));
        },
        error: () => this.message.set('Tu envío se registró, pero no pudimos actualizar tus estados.'),
      });
    this.loadStandings();
  }

  private loadPage(teamId: number | null, competitionId: number | null): Observable<PageResult> {
    const denied: PageResult = { kind: 'denied' };
    if (!teamId || !competitionId) return of(denied);
    return this.teamsApi.loadMine().pipe(
      switchMap((groups) => {
        const team = activeTeams(groups).find((entry) => entry.groupId === teamId);
        if (!team) return of(denied);
        return forkJoin({
          competitions: this.competitionsApi.listByTeam(teamId),
          assigned: this.teamsApi.assignedProblems(teamId),
        }).pipe(
          map(({ competitions, assigned }): PageResult => {
            const competition = competitions.find((entry) => entry.competitionId === competitionId);
            if (!competition) return denied;
            if (competition.requiresKey && !competition.hasAccess) return { kind: 'locked', team, competition };
            return {
              kind: 'ready',
              team,
              competition,
              items: assigned.items.filter((item) => item.competition.id === competitionId),
            };
          }),
          catchError((error: unknown) =>
            error instanceof HttpErrorResponse && (error.status === 403 || error.status === 404)
              ? of(denied)
              : throwError(() => error),
          ),
        );
      }),
    );
  }
}
