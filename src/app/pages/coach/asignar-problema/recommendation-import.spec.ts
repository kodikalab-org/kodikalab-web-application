import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AgentProblem } from '../../../core/agent-api';
import { API_URL } from '../../../core/api';
import type { CatalogProblem } from '../../../core/problems-api';
import { RecommendationHandoff } from '../../../core/recommendation-handoff';
import { Session } from '../../../core/session';
import { AsignarProblema } from './asignar-problema';
import { AssignmentStore, MAX_PROBLEMS_PER_ASSIGNMENT } from './assignment-store';

const IMPORT = '/api/problems/codeforces/import';

const catalogProblem = (id: number, code = `${id}A`): CatalogProblem => ({
  id, title: `P${id}`, url: null, sourcePlatform: 'CODEFORCES', sourceCode: code, difficultyRating: '800',
  timeLimitMs: null, memoryLimitMb: null, topics: [],
});
const listed = (problemId: number): AgentProblem => ({
  problemId, title: `P${problemId}`, url: `https://codeforces.com/problemset/problem/${problemId}/A`, topic: 'dp',
  difficulty: '900', reason: 'r', source: 'CATALOG',
});
const external = (contest: number): AgentProblem => ({
  problemId: null, title: `CF${contest}`, url: `https://codeforces.com/problemset/problem/${contest}/B`,
  topic: 'dp', difficulty: '900', reason: 'r', source: 'CODEFORCES',
});

describe('Recommended problems on the assignment screen', () => {
  let http: HttpTestingController;
  let store: AssignmentStore;
  let handoff: RecommendationHandoff;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [AssignmentStore, provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: API_URL, useValue: '/api' }],
    });
    TestBed.inject(Session).logout();
    http = TestBed.inject(HttpTestingController);
    store = TestBed.inject(AssignmentStore);
    handoff = TestBed.inject(RecommendationHandoff);
    TestBed.tick();
  });
  afterEach(() => http.verify());

  const ids = () => store.selected().map((item) => item.id);

  it('adds catalog problems without removing or duplicating what was selected', () => {
    store.toggle(catalogProblem(1));
    store.addRecommended([listed(1), listed(2), listed(2)]);
    expect(ids()).toEqual([1, 2]);
    expect(store.selected()[1]).toMatchObject({ title: 'P2', difficultyRating: '900', sourceCode: '2A',
      sourcePlatform: 'CODEFORCES' });
    expect(store.teamId()).toBeNull();
    expect(store.competitionId()).toBeNull();
  });

  it('imports the Codeforces ones one at a time and shows the progress', () => {
    store.addRecommended([external(10), external(20), external(10)]);
    expect(store.importing()).toEqual({ done: 0, total: 2 });
    const first = http.expectOne(IMPORT);
    expect(first.request.body).toEqual({ code: '10B' });
    first.flush({ created: true, problem: catalogProblem(100, '10B') });
    expect(store.importing()).toEqual({ done: 1, total: 2 });
    http.expectOne(IMPORT).flush({ created: false, problem: catalogProblem(200, '20B') });
    expect(store.importing()).toBeNull();
    expect(ids()).toEqual([100, 200]);
  });

  it('does not import what is already selected and never unselects an imported duplicate', () => {
    store.toggle(catalogProblem(100, '10B'));
    store.addRecommended([external(10)]);
    http.expectNone(IMPORT);
    store.addRecommended([external(20)]);
    http.expectOne(IMPORT).flush({ created: false, problem: catalogProblem(100, '10B') });
    expect(ids()).toEqual([100]);
  });

  it('joins a second delivery to the running queue', () => {
    store.addRecommended([external(10)]);
    store.addRecommended([external(10), external(20)]);
    const first = http.expectOne(IMPORT);
    expect(store.importing()).toEqual({ done: 0, total: 2 });
    first.flush({ created: true, problem: catalogProblem(100, '10B') });
    http.expectOne(IMPORT).flush({ created: true, problem: catalogProblem(200, '20B') });
    expect(ids()).toEqual([100, 200]);
  });

  it('goes on after a failure, lists it and retries only what failed', () => {
    store.addRecommended([external(10), external(20), { ...external(30), url: null }]);
    http.expectOne(IMPORT).flush({}, { status: 503, statusText: 'Unavailable' });
    http.expectOne(IMPORT).flush({ created: true, problem: catalogProblem(200, '20B') });
    expect(store.importFailures().map((item) => [item.problem.title, item.retryable])).toEqual(
      [['CF30', false], ['CF10', true]]);
    expect(store.importFailures()[1].reason).toContain('Codeforces no está disponible');
    store.retryImports();
    expect(store.importFailures().map((item) => item.problem.title)).toEqual(['CF30']);
    http.expectOne(IMPORT).flush({ created: true, problem: catalogProblem(100, '10B') });
    expect(ids()).toEqual([200, 100]);
  });

  it('respects the maximum and does not import what would not fit', () => {
    for (let id = 1; id < MAX_PROBLEMS_PER_ASSIGNMENT; id++) store.toggle(catalogProblem(id));
    store.addRecommended([listed(902), external(900), external(901)]);
    expect(store.selected().length).toBe(MAX_PROBLEMS_PER_ASSIGNMENT);
    http.expectNone(IMPORT);
    expect(store.importNotice()).toContain('2 problemas no entraron');
    expect(store.importing()).toBeNull();
  });

  it('cancels the imports when the selection is cleared or the account changes', () => {
    store.addRecommended([external(10), external(20)]);
    const pending = http.expectOne(IMPORT);
    store.clear();
    expect(pending.cancelled).toBe(true);
    expect(store.importing()).toBeNull();
    store.addRecommended([external(30)]);
    const next = http.expectOne(IMPORT);
    TestBed.inject(Session).account.set(
      { token: 't', email: 'b@kodikalab.test', role: 'COACH', expiresAt: Date.now() + 60_000 });
    TestBed.tick();
    expect(next.cancelled).toBe(true);
    expect(ids()).toEqual([]);
    TestBed.inject(Session).logout();
  });

  it('receives the choice also when the screen is already open, and blocks Continuar while importing', async () => {
    const fixture = TestBed.createComponent(AsignarProblema);
    fixture.detectChanges();
    http.expectOne((request) => request.url === '/api/problems')
      .flush({ items: [], page: 0, size: 10, totalItems: 0, totalPages: 0 });
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const next = () => [...root.querySelectorAll('a')].find((item) => item.textContent!.includes('Continuar'))!;

    handoff.offer([listed(5), external(10)]);
    await fixture.whenStable();
    expect(ids()).toEqual([5]);
    expect(handoff.pending()).toEqual([]);
    expect(root.textContent).toContain('Importando de Codeforces: 1 de 1');
    expect(next().getAttribute('aria-disabled')).toBe('true');

    http.expectOne(IMPORT).flush({}, { status: 404, statusText: 'Not Found' });
    await fixture.whenStable();
    expect(root.textContent).toContain('CF10');
    expect(root.textContent).toContain('El problema no existe en Codeforces');
    expect(next().getAttribute('aria-disabled')).not.toBe('true');
    [...root.querySelectorAll('button')].find((item) => item.textContent!.includes('Reintentar importación'))!.click();
    http.expectOne(IMPORT).flush({ created: true, problem: catalogProblem(100, '10B') });
    await fixture.whenStable();
    expect(ids()).toEqual([5, 100]);
    expect(root.textContent).not.toContain('No se pudieron agregar');
  });
});
