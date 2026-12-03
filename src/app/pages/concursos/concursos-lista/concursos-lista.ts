import { KlTableStyles } from '../../../shared/table/table-styles';
import { Loader } from '../../../shared/loader/loader';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BehaviorSubject, catchError, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { CompetitionsApi, ContestListItem } from '../../../core/competitions-api';
import { keepInUrl } from '../../../shared/keep-in-url';
import { TeamCompetition, positiveId } from '../../../core/team-api';
import { AssignedProblem, TeamsApi } from '../../../core/teams-api';
import {
  ActiveTeam, ContestRow, STATUS_BADGE, STATUS_LABEL, activeTeams, contestProgress, durationMinutes,
  formatCountdown, formatDateTime, formatDuration, injectNow, problemStatus, splitContests,
} from '../concursos-model';

interface TeamContests {
  team: ActiveTeam;
  competitions: ContestListItem[];
  /** `null` when the assigned problems could not be read: progress is then unknown. */
  assigned: AssignedProblem[] | null;
}

type LoadState = 'loading' | 'ready' | 'error';

/** `/concursos`: Codeforces-style contest list of my active groups, with my progress in each. */
@Component({
  selector: 'app-concursos-lista',
  imports: [KlTableStyles, Loader, RouterLink],
  templateUrl: './concursos-lista.html',
  host: { class: 'block' },
})
export class ConcursosLista {
  private readonly teamsApi = inject(TeamsApi);
  private readonly competitionsApi = inject(CompetitionsApi);
  private readonly reload$ = new BehaviorSubject<void>(undefined);
  protected readonly now = injectNow(30_000);

  protected readonly state = signal<LoadState>('loading');
  protected readonly teams = signal<ActiveTeam[]>([]);
  private readonly data = signal<TeamContests[]>([]);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly filter = signal<number | null>(positiveId(this.route.snapshot.queryParamMap.get('teamId')));

  private readonly visible = computed(() => {
    const only = this.filter();
    return this.data().filter((entry) => only === null || entry.team.groupId === only);
  });

  private readonly rows = computed<ContestRow[]>(() =>
    this.visible().flatMap((entry) =>
      entry.competitions.map((competition) => ({
        competition,
        teamName: entry.team.name,
        progress: entry.assigned
          ? contestProgress(entry.assigned, competition.competitionId, competition.problemsCount)
          : null,
      })),
    ),
  );

  protected readonly contests = computed(() => splitContests(this.rows()));

  protected readonly tables = computed(() => [
    {
      id: 'actuales',
      title: 'Concursos actuales y próximos',
      rows: this.contests().current,
      empty: 'No hay concursos en curso ni programados.',
    },
    {
      id: 'pasados',
      title: 'Concursos pasados',
      rows: this.contests().past,
      empty: 'Aún no hay concursos finalizados.',
    },
  ]);

  protected readonly summary = computed(() => {
    const entries = this.visible();
    // A total that leaves out an unreadable group would be a made-up figure.
    const known = entries.every((entry) => entry.assigned !== null);
    const assigned = entries.flatMap((entry) => entry.assigned ?? []);
    const count = (status: string) => assigned.filter((item) => problemStatus(item) === status).length;
    return {
      active: this.rows().filter((row) => row.competition.status === 'EN_CURSO').length,
      solved: known ? `${count('RESUELTO')} / ${assigned.length}` : '—',
      pending: known ? count('PENDIENTE') : '—',
    };
  });

  protected readonly statusLabel = STATUS_LABEL;
  protected readonly statusBadge = STATUS_BADGE;
  protected readonly formatDateTime = formatDateTime;

  constructor() {
    this.reload$
      .pipe(
        tap(() => this.state.set('loading')),
        switchMap(() =>
          this.load().pipe(
            map((data) => ({ data }) as { data: TeamContests[] } | null),
            catchError(() => of(null)),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => {
        if (!result) {
          this.state.set('error');
          return;
        }
        this.data.set(result.data);
        this.teams.set(result.data.map((entry) => entry.team));
        // A group of the address that is no longer mine must not hide every contest.
        if (!this.teams().some((team) => team.groupId === this.filter())) this.filter.set(null);
        this.state.set('ready');
      });
  }

  protected retry() {
    this.reload$.next();
  }

  protected selectTeam(value: string) {
    const teamId = value ? Number(value) : null;
    this.filter.set(teamId);
    keepInUrl(this.router, this.route, { teamId });
  }

  protected duration(competition: TeamCompetition): string {
    return formatDuration(durationMinutes(competition.startsAt, competition.endsAt));
  }

  /** "Empieza en …" for scheduled contests and "Termina en …" for running ones. */
  protected countdown(competition: TeamCompetition): string {
    const target = Date.parse(competition.status === 'PROGRAMADA' ? competition.startsAt : competition.endsAt);
    if (Number.isNaN(target)) return '';
    if (competition.status === 'PROGRAMADA') return `Empieza en ${formatCountdown(target - this.now())}`;
    if (competition.status === 'EN_CURSO') return `Termina en ${formatCountdown(target - this.now())}`;
    return '';
  }

  protected percent(row: ContestRow): number {
    const progress = row.progress;
    return progress && progress.total ? Math.round((progress.solved / progress.total) * 100) : 0;
  }

  private load() {
    return this.teamsApi.loadMine().pipe(
      switchMap((groups) => {
        const teams = activeTeams(groups);
        if (!teams.length) return of([] as TeamContests[]);
        return forkJoin(
          teams.map((team) =>
            forkJoin({
              competitions: this.competitionsApi.listByTeam(team.groupId),
              assigned: this.teamsApi.assignedProblems(team.groupId).pipe(
                map((response) => response.items as AssignedProblem[] | null),
                catchError(() => of(null)),
              ),
            }).pipe(map((result) => ({ team, ...result }))),
          ),
        );
      }),
    );
  }
}
