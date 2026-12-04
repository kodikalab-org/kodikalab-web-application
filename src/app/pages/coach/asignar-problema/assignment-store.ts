import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription, finalize, map, switchMap, tap } from 'rxjs';
import { AgentProblem } from '../../../core/agent-api';
import { fieldErrors } from '../../../core/api';
import { BibliographyApi, BibliographyDraft } from '../../../core/bibliography-api';
import {
  CodeforcesProblemsApi,
  codeforcesCodeFrom,
  codeforcesImportError,
} from '../../../core/codeforces-problems-api';
import {
  AssignRequest,
  CatalogProblem,
  ProblemsApi,
  SourcePlatform,
  problemsError,
} from '../../../core/problems-api';
import { plural } from '../../../shared/plural';
import { TeamApi, TeamCompetition } from '../../../core/team-api';
import { Session } from '../../../core/session';
import { CoachGroup, TeamsApi } from '../../../core/teams-api';

/** The backend rejects requests with more problems than this. */
export const MAX_PROBLEMS_PER_ASSIGNMENT = 50;
export const DEFAULT_SCORE = 1;
export const DEFAULT_COLOR = '#FF0000';

/** Letter, score and balloon color the coach chose for one selected problem. */
export interface ItemSettings {
  letter: string;
  score: number | null;
  color: string;
}

/** A recommended Codeforces problem that could not be brought into the selection. */
export interface ImportFailure {
  problem: AgentProblem;
  reason: string;
  /** `false` when trying again cannot help (there is no Codeforces link to import). */
  retryable: boolean;
}

const HOSTS: [RegExp, SourcePlatform][] = [
  [/^https?:\/\/([\w-]+\.)?codeforces\.com\//i, 'CODEFORCES'],
  [/^https?:\/\/([\w-]+\.)?cses\.fi\//i, 'CSES'],
  [/^https?:\/\/([\w-]+\.)?atcoder\.jp\//i, 'ATCODER'],
];

/** A recommendation that is already in the catalog, in the shape the selection uses. */
function toCatalogProblem(problem: AgentProblem, id: number): CatalogProblem {
  const url = problem.url && /^https?:\/\//i.test(problem.url) ? problem.url : null;
  const platform = HOSTS.find(([host]) => host.test(url ?? ''))?.[1] ?? null;
  return {
    id,
    title: problem.title,
    url,
    sourcePlatform: platform,
    sourceCode: platform === 'CODEFORCES' ? codeforcesCodeFrom(url ?? '') : null,
    difficultyRating: problem.difficulty,
    timeLimitMs: null,
    memoryLimitMb: null,
    topics: [],
  };
}

const failureKey = (problem: AgentProblem) => problem.url ?? problem.title;

/**
 * State shared by the three steps of the assignment (catalog, configuration and confirmation). It is
 * provided at the route level, so it lives while the coach moves between the steps and is gone after leaving.
 */
@Injectable()
export class AssignmentStore {
  private readonly problems = inject(ProblemsApi);
  private readonly teamsApi = inject(TeamsApi);
  private readonly teamApi = inject(TeamApi);
  private readonly session = inject(Session);
  private readonly codeforces = inject(CodeforcesProblemsApi);
  private readonly bibliographyApi = inject(BibliographyApi);

  /** Additional bibliography chosen per selected problem; saved once the problems are assigned. */
  readonly bibliography = signal<Record<number, BibliographyDraft[]>>({});
  /** Links that could not be saved after the last successful assignment. */
  readonly bibliographyFailures = signal<string[]>([]);

  /** Progress of the Codeforces imports of recommended problems; `null` when nothing is being imported. */
  readonly importing = signal<{ done: number; total: number } | null>(null);
  readonly importFailures = signal<ImportFailure[]>([]);
  /** Explains the recommendations left out because of the maximum. */
  readonly importNotice = signal<string | null>(null);
  private queue: { problem: AgentProblem; code: string }[] = [];
  private current?: Subscription;
  private imported = 0;
  private leftOut = 0;

  /** Catalog problems the coach picked, in the order they were picked (that order is the request order). */
  readonly selected = signal<CatalogProblem[]>([]);
  private readonly settings = signal<Record<number, ItemSettings>>({});

  readonly teams = signal<CoachGroup[]>([]);
  readonly teamsLoading = signal(false);
  readonly teamsError = signal<string | null>(null);
  readonly teamId = signal<number | null>(null);
  readonly competitions = signal<TeamCompetition[]>([]);
  readonly competitionsLoading = signal(false);
  readonly competitionsError = signal<string | null>(null);
  readonly competitionId = signal<number | null>(null);

  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  private readonly errors = signal<Record<string, string>>({});

  readonly canAdd = computed(() => this.selected().length < MAX_PROBLEMS_PER_ASSIGNMENT);
  readonly team = computed(() => this.teams().find((t) => t.groupId === this.teamId()) ?? null);
  /** Only competitions that are still open to new problems. */
  readonly assignableCompetitions = computed(() =>
    this.competitions().filter((c) => c.status === 'PROGRAMADA' || c.status === 'EN_CURSO'),
  );
  readonly competition = computed(
    () => this.assignableCompetitions().find((c) => c.competitionId === this.competitionId()) ?? null,
  );

  readonly rows = computed(() =>
    this.selected().map((problem) => ({ problem, ...this.settingsFor(problem.id) })),
  );
  readonly totalScore = computed(() => this.rows().reduce((sum, row) => sum + (row.score ?? 0), 0));

  /** Body of `POST /problems/assign`; `null` until there is a competition and at least one problem. */
  readonly request = computed<AssignRequest | null>(() => {
    const competitionId = this.competitionId();
    const rows = this.rows();
    if (competitionId === null || rows.length === 0) return null;
    return {
      competitionId,
      problems: rows.map((row) => ({
        problemId: row.problem.id,
        letter: row.letter.trim().toUpperCase() || null,
        score: row.score ?? DEFAULT_SCORE,
        balloonColor: row.color.trim().toUpperCase(),
      })),
    };
  });

  readonly competitionError = computed(() => this.errors()['competitionId'] ?? null);
  readonly generalError = computed(() => this.errors()['problems'] ?? this.errors()['body'] ?? null);
  readonly hasFieldErrors = computed(() => Object.keys(this.errors()).length > 0);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.current?.unsubscribe());
    // The route-level injector outlives the page, so a different user must not inherit the previous selection.
    let first = true;
    effect(() => {
      this.session.account();
      this.session.demo();
      untracked(() => {
        if (first) first = false;
        else this.resetAll();
      });
    });
  }

  isSelected(problemId: number): boolean {
    return this.selected().some((problem) => problem.id === problemId);
  }

  /** Adds the problem, or removes it when it was already selected. Returns false when the cap blocks the add. */
  toggle(problem: CatalogProblem): boolean {
    if (this.isSelected(problem.id)) {
      this.remove(problem.id);
      return true;
    }
    if (!this.canAdd()) return false;
    this.bibliographyFailures.set([]);
    this.selected.update((list) => [...list, problem]);
    return true;
  }

  remove(problemId: number): void {
    this.selected.update((list) => list.filter((problem) => problem.id !== problemId));
    this.setDrafts(problemId, []);
  }

  clear(): void {
    this.cancelImports();
    this.selected.set([]);
    this.bibliography.set({});
  }

  setDrafts(problemId: number, drafts: BibliographyDraft[]): void {
    this.bibliography.update((all) => {
      const next = { ...all, [problemId]: drafts };
      if (!drafts.length) delete next[problemId];
      return next;
    });
  }

  /**
   * Adds the problems chosen in the assistant to the current selection. Those that are not in the catalog yet are
   * imported from Codeforces one at a time.
   */
  addRecommended(problems: AgentProblem[]): void {
    if (!this.importing()) {
      this.leftOut = 0;
      this.importNotice.set(null);
    }
    for (const problem of problems) {
      if (problem.problemId !== null) {
        if (!this.isSelected(problem.problemId) && !this.toggle(toCatalogProblem(problem, problem.problemId))) {
          this.leftOut++;
        }
        continue;
      }
      const code = codeforcesCodeFrom(problem.url ?? '');
      this.forgetFailure(problem);
      if (code === null) {
        this.fail(problem, 'No tiene un enlace de Codeforces para importarlo.', false);
      } else if (!this.queue.some((item) => item.code === code) && !this.hasCodeforcesCode(code)) {
        this.queue.push({ problem, code });
      }
    }
    this.importNext();
  }

  retryImports(): void {
    const retry = this.importFailures().filter((failure) => failure.retryable);
    this.addRecommended(retry.map((failure) => failure.problem));
  }

  dismissImportFailures(): void {
    this.importFailures.set([]);
  }

  private importNext(): void {
    if (!this.canAdd()) {
      // What is still waiting cannot fit, so it is not imported (the one in flight reports itself).
      this.leftOut += this.queue.splice(this.current ? 1 : 0).length;
    }
    if (this.leftOut) {
      this.importNotice.set(
        `${plural(this.leftOut, 'problema')} no ${this.leftOut === 1 ? 'entró' : 'entraron'}: ` +
          `puedes asignar hasta ${MAX_PROBLEMS_PER_ASSIGNMENT} por vez.`,
      );
    }
    const next = this.queue[0];
    if (!next) {
      this.imported = 0;
      this.importing.set(null);
      return;
    }
    this.importing.set({ done: this.imported, total: this.imported + this.queue.length });
    if (this.current) return;
    this.current = this.codeforces.importByCode(next.code).subscribe({
      next: ({ problem }) => {
        if (!this.isSelected(problem.id) && !this.toggle(problem)) this.leftOut++;
        this.finishImport();
      },
      error: (error: unknown) => {
        this.fail(next.problem, codeforcesImportError(error), true);
        this.finishImport();
      },
    });
  }

  private finishImport(): void {
    this.current = undefined;
    this.queue.shift();
    this.imported++;
    this.importNext();
  }

  private hasCodeforcesCode(code: string): boolean {
    return this.selected().some(
      (problem) =>
        problem.sourcePlatform === 'CODEFORCES' &&
        codeforcesCodeFrom(problem.sourceCode || problem.url || '') === code,
    );
  }

  private fail(problem: AgentProblem, reason: string, retryable: boolean): void {
    this.importFailures.update((list) => [...list, { problem, reason, retryable }]);
  }

  private forgetFailure(problem: AgentProblem): void {
    this.importFailures.update((list) =>
      list.filter((failure) => failureKey(failure.problem) !== failureKey(problem)),
    );
  }

  private cancelImports(): void {
    this.current?.unsubscribe();
    this.current = undefined;
    this.queue = [];
    this.imported = 0;
    this.leftOut = 0;
    this.importing.set(null);
    this.importFailures.set([]);
    this.importNotice.set(null);
  }

  settingsFor(problemId: number): ItemSettings {
    return this.settings()[problemId] ?? { letter: '', score: DEFAULT_SCORE, color: DEFAULT_COLOR };
  }

  setSettings(settings: Record<number, ItemSettings>): void {
    this.settings.set(settings);
  }

  /** Teams the coach manages and can assign to (drafts have no competitions). Always asks again: the list may have changed. */
  loadTeams(): void {
    if (this.teamsLoading()) return;
    this.teamsLoading.set(true);
    this.teamsError.set(null);
    this.teamsApi
      .loadMine()
      .pipe(finalize(() => this.teamsLoading.set(false)))
      .subscribe({
        next: (mine) => {
          const own = mine.filter((group): group is CoachGroup => 'activeMembers' in group);
          this.teams.set(own.filter((group) => group.status !== 'BORRADOR'));
        },
        error: (error) => this.teamsError.set(problemsError(error)),
      });
  }

  /** Contest requested in the URL, applied when the team's competitions arrive. */
  private pendingCompetitionId: number | null = null;

  /** Opens the flow with a team and contest already chosen (links from the contest list). */
  preselect(teamId: number, competitionId: number): void {
    this.selectTeam(teamId);
    this.pendingCompetitionId = competitionId;
  }

  selectTeam(teamId: number | null): void {
    this.pendingCompetitionId = null;
    this.teamId.set(teamId);
    this.competitionId.set(null);
    this.competitions.set([]);
    this.loadCompetitions(teamId);
  }

  /** Asks again for the competitions of the chosen team (for example after the coach created a contest). */
  refreshCompetitions(): void {
    this.loadCompetitions(this.teamId());
  }

  private loadCompetitions(teamId: number | null): void {
    this.competitionsError.set(null);
    this.competitionsLoading.set(teamId !== null);
    if (teamId === null) return;
    this.teamApi
      .competitions(teamId)
      .subscribe({
        next: (competitions) => {
          if (this.teamId() !== teamId) return;
          this.competitionsLoading.set(false);
          this.competitions.set(competitions);
          const pending = this.pendingCompetitionId;
          this.pendingCompetitionId = null;
          if (pending !== null && competitions.some((c) => c.competitionId === pending)) {
            this.competitionId.set(pending);
          }
        },
        error: (error) => {
          if (this.teamId() !== teamId) return;
          this.competitionsLoading.set(false);
          this.competitionsError.set(problemsError(error));
        },
      });
  }

  /** Messages the backend attached to the fields of problem `index` (`problems[index].letter`, ...). */
  rowErrors(index: number): string[] {
    const prefix = `problems[${index}].`;
    return Object.entries(this.errors())
      .filter(([key]) => key.startsWith(prefix))
      .map(([, message]) => message);
  }

  clearErrors(): void {
    this.errors.set({});
    this.errorMessage.set(null);
  }

  /** Sends the assignment. Success resets the store; an error keeps the selection and maps the field errors. */
  submit() {
    const body = this.request();
    this.clearErrors();
    this.submitting.set(true);
    return this.problems.assign(body as AssignRequest).pipe(
      tap({
        error: (error) => {
          this.errors.set(fieldErrors(error));
          this.errorMessage.set(problemsError(error));
        },
      }),
      // The problems are assigned: a link that cannot be saved is reported, never turned into a failure.
      switchMap((response) =>
        this.bibliographyApi.saveDrafts(response.assigned ?? [], this.bibliography()).pipe(
          map((failures) => {
            this.reset();
            this.bibliographyFailures.set(failures);
            return response;
          }),
        ),
      ),
      finalize(() => this.submitting.set(false)),
    );
  }

  /** Forgets everything, including the teams, as when another user signs in. */
  private resetAll(): void {
    this.reset();
    this.teams.set([]);
    this.teamId.set(null);
    this.competitions.set([]);
  }

  /** Forgets the selection and the configuration; the coach teams stay loaded. */
  reset(): void {
    this.cancelImports();
    this.selected.set([]);
    this.settings.set({});
    this.bibliography.set({});
    this.bibliographyFailures.set([]);
    this.competitionId.set(null);
    this.clearErrors();
  }
}
