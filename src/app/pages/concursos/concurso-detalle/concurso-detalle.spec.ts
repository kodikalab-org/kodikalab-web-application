import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { ConcursoDetalle } from './concurso-detalle';
import {
  HOUR, TEAMS, assignedItem, assignedRequest, competitionItem, competitionsRequest, configure, iso,
  teamRequest,
} from '../concursos-test-data';

const COLORS = ['#EF4444', '#22C55E', '#3B82F6', '#EAB308'];
const cellOf = (i: number, over: object) => ({
  competitionProblemId: 101 + i, letter: 'ABCD'[i], result: 'SIN_INTENTOS', attempts: 0, minutes: null, firstSolve: false, ...over,
});

const STANDINGS = {
  competitionId: 10,
  teamId: 1,
  eventName: 'Contest A',
  status: 'EN_CURSO',
  penaltyRule: 'ICPC_20_MIN',
  startsAt: null,
  endsAt: null,
  frozen: false,
  freezeStartsAt: null,
  liveView: false,
  problems: ['A', 'B', 'C', 'D'].map((letter, i) => ({
    competitionProblemId: 101 + i, letter, title: `Problema ${letter}`, score: null, balloonColor: COLORS[i],
  })),
  rows: [
    {
      position: 1, userId: 7, fullName: 'Ana Perez', solved: 2, score: 0, penaltyMinutes: 85,
      cells: [
        cellOf(0, { result: 'RESUELTO', attempts: 1, minutes: 25, firstSolve: true }),
        cellOf(1, { result: 'RESUELTO', attempts: 3, minutes: 60 }),
        cellOf(2, { result: 'EN_PROGRESO', attempts: 3 }),
        cellOf(3, { result: 'FROZEN', attempts: 1 }),
      ],
    },
    {
      position: 2, userId: 8, fullName: 'Luis Rojas', solved: 0, score: 0, penaltyMinutes: 0,
      cells: [0, 1, 2, 3].map((i) => cellOf(i, {})),
    },
  ],
};

describe('ConcursoDetalle', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    http = configure([
      provideRouter([
        { path: 'concursos/:teamId/:competitionId', component: ConcursoDetalle },
        { path: 'concursos', children: [] },
      ]),
    ]);
  });

  const statuses = ['RESUELTO', 'PENDIENTE', 'EN_PROGRESO', 'SIN_INTENTOS'];
  /** Platform of the assigned problems: only the ones outside Codeforces are registered by hand. */
  let platform = 'ATCODER';
  beforeEach(() => (platform = 'ATCODER'));
  const assignedBody = (competitionStatus: 'PROGRAMADA' | 'EN_CURSO' | 'FINALIZADA' = 'EN_CURSO') => ({
    teamId: 1,
    total: 4,
    items: statuses.map((status, i) => {
      const item = assignedItem(101 + i, 10, 'ABCD'[i], status, competitionStatus);
      return { ...item, problem: { ...item.problem, sourcePlatform: platform } };
    }),
  });

  async function open(url: string, status: 'PROGRAMADA' | 'EN_CURSO' | 'FINALIZADA' = 'EN_CURSO', bibliography: unknown[] = []) {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url, ConcursoDetalle);
    teamRequest(http).flush(TEAMS);
    competitionsRequest(http, 1).flush({
      teamId: 1,
      total: 1,
      items: [
        competitionItem(
          10, 'Contest A', status,
          iso(status === 'PROGRAMADA' ? 3 * HOUR : -HOUR),
          iso(status === 'PROGRAMADA' ? 5 * HOUR : HOUR),
          4,
        ),
      ],
    });
    assignedRequest(http, 1).flush(assignedBody(status));
    http.expectOne('/api/competitions/10/bibliography').flush({ competitionId: 10, items: bibliography });
    http.expectOne('/api/competitions/10/standings').flush({ ...STANDINGS, status });
    http
      .expectOne('/api/analytics/teams/1/progress/me')
      .flush({ teamId: 1, membershipId: 10, userId: 7, acceptedProblems: 1 });
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    return { harness, root: harness.routeNativeElement as HTMLElement };
  }

  it('shows the contest header with team, status, duration, penalty rule and remaining time', async () => {
    const { root } = await open('/concursos/1/10');
    const header = root.querySelector('header')!.textContent!;
    expect(header).toContain('Contest A');
    expect(header).toContain('Alfa ICPC');
    expect(header).toContain('En curso');
    expect(header).toContain('2 h');
    expect(header).toContain('ICPC (20 min por envío incorrecto)');
    expect(header).toMatch(/Termina en \d+ h|Termina en \d+ min/);
  });

  it('lists the problems with the statement link and the Codeforces submit link built by submitUrl', async () => {
    const { root } = await open('/concursos/1/10');
    const rows = root.querySelectorAll('ul[aria-label="Problemas del concurso"] li');
    expect(rows.length).toBe(4);
    const statement = rows[0].querySelector<HTMLAnchorElement>('a[href="https://codeforces.com/contest/1850/problem/A"]')!;
    expect(statement.target).toBe('_blank');
    const submit = Array.from(rows[0].querySelectorAll('a')).find((a) => a.textContent?.includes('Enviar en Codeforces'))!;
    expect(submit.getAttribute('href')).toBe('https://codeforces.com/contest/1850/submit/A');
    expect(submit.target).toBe('_blank');
    expect(rows[0].textContent).toContain('Resuelto');
    expect(rows[1].textContent).toContain('Pendiente de verificación');
    expect(rows[0].textContent).toContain('1200');
    expect(rows[0].textContent).toContain('Greedy');
  });

  it('shows the bibliography links next to their problem', async () => {
    const { root } = await open('/concursos/1/10', 'EN_CURSO', [
      { competitionProblemId: 102, entries: [{ id: 1, title: 'Libro de grafos', url: 'https://libros.example/g' }] },
    ]);
    const rows = root.querySelectorAll('ul[aria-label="Problemas del concurso"] > li');
    expect(rows[0].textContent).not.toContain('Bibliografía');
    const link = rows[1].querySelector<HTMLAnchorElement>('a[href="https://libros.example/g"]')!;
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
  });

  it('registers a submission with language and evidence URL, then refreshes the statuses', async () => {
    const { harness, root } = await open('/concursos/1/10');
    const row = root.querySelectorAll('ul[aria-label="Problemas del concurso"] li')[3];
    Array.from(row.querySelectorAll('button')).find((b) => b.textContent?.includes('Registrar envío'))!.click();
    harness.detectChanges();
    const dialog = root.querySelector('[role="dialog"]')!;
    expect(dialog).not.toBeNull();
    const language = dialog.querySelector<HTMLSelectElement>('select[aria-label="Lenguaje"]')!;
    language.value = 'Python 3.11';
    language.dispatchEvent(new Event('change'));
    const evidence = dialog.querySelector<HTMLInputElement>('input[aria-label="URL de evidencia del envío"]')!;
    evidence.value = 'https://codeforces.com/contest/1850/submission/1';
    evidence.dispatchEvent(new Event('input'));
    harness.detectChanges();
    Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent?.includes('Guardar envío'))!.click();
    const post = http.expectOne('/api/competitions/teams/1/problems/104/resolutions');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual({
      language: 'Python 3.11',
      evidenceUrl: 'https://codeforces.com/contest/1850/submission/1',
    });
    post.flush({
      resolution: { resolutionId: 5, membershipId: 10, membershipTeamId: 1, competitionProblemId: 104, competitionId: 10, competitionTeamId: 1, problemId: 104, verdict: 'PENDIENTE' },
      registrationMethod: 'MANUAL',
      progress: { teamId: 1, membershipId: 10, userId: 7, acceptedProblems: 1 },
    });
    assignedRequest(http, 1).flush(assignedBody());
    http.expectOne('/api/competitions/10/standings').flush(STANDINGS);
    harness.detectChanges();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(root.textContent).toContain('Envío registrado');
  });

  async function registerProblemD(refreshedStatus: string) {
    const { harness, root } = await open('/concursos/1/10');
    const row = root.querySelectorAll('ul[aria-label="Problemas del concurso"] li')[3];
    Array.from(row.querySelectorAll('button')).find((b) => b.textContent?.includes('Registrar envío'))!.click();
    harness.detectChanges();
    const dialog = root.querySelector('[role="dialog"]')!;
    Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent?.includes('Guardar envío'))!.click();
    http.expectOne('/api/competitions/teams/1/problems/104/resolutions').flush({
      resolution: { resolutionId: 5, membershipId: 10, membershipTeamId: 1, competitionProblemId: 104, competitionId: 10, competitionTeamId: 1, problemId: 104, verdict: 'PENDIENTE' },
      registrationMethod: 'MANUAL',
      progress: { teamId: 1, membershipId: 10, userId: 7, acceptedProblems: 1 },
    });
    const body = assignedBody();
    assignedRequest(http, 1).flush({
      ...body,
      items: body.items.map((item) => (item.competitionProblemId === 104 ? { ...item, status: refreshedStatus } : item)),
    });
    http.expectOne('/api/competitions/10/standings').flush(STANDINGS);
    harness.detectChanges();
    return root;
  }

  it('says the problem is solved when the refreshed status is RESUELTO, not that it is pending', async () => {
    const root = await registerProblemD('RESUELTO');
    const text = root.textContent!;
    expect(text).toContain('Envío registrado: el problema D quedó como resuelto.');
    expect(text).not.toContain('Quedó pendiente de verificación');
  });

  it('says it is pending verification only when the refreshed status is PENDIENTE', async () => {
    const root = await registerProblemD('PENDIENTE');
    expect(root.textContent).toContain('Envío registrado para el problema D. Quedó pendiente de verificación.');
  });

  it('uses a neutral message for any other resulting status', async () => {
    const root = await registerProblemD('EN_PROGRESO');
    expect(root.textContent).toContain('Envío registrado para el problema D.');
    expect(root.textContent).not.toContain('Quedó pendiente de verificación');
    expect(root.textContent).not.toContain('quedó como resuelto');
  });

  it('verifies Codeforces problems on Codeforces instead of offering the manual registration the API rejects', async () => {
    platform = 'CODEFORCES';
    const { harness, root } = await open('/concursos/1/10');
    const row = () => root.querySelectorAll('ul[aria-label="Problemas del concurso"] li')[3];
    expect(root.textContent).not.toContain('Registrar envío');
    Array.from(row().querySelectorAll('button')).find((b) => b.textContent?.includes('Verificar en Codeforces'))!.click();
    http.expectOne('/api/competitions/teams/1/problems/104/resolutions/codeforces').flush({
      handle: 'ana', found: 1, imported: 1, updated: 0, pending: false,
      progress: { teamId: 1, membershipId: 10, userId: 7, acceptedProblems: 1 },
    });
    assignedRequest(http, 1).flush(assignedBody());
    http.expectOne('/api/competitions/10/standings').flush(STANDINGS);
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(row().textContent).toContain('Encontramos 1 envío de ana.');
  });

  it('keeps the Codeforces verification open once the contest ended', async () => {
    platform = 'CODEFORCES';
    const { root } = await open('/concursos/1/10', 'FINALIZADA');
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('ul[aria-label="Problemas del concurso"] button'));
    expect(buttons.length).toBe(4);
    expect(buttons.every((b) => !b.disabled)).toBe(true);
    const text = root.textContent!.replace(/\s+/g, ' ');
    expect(text).not.toContain('ya no se verifican');
    expect(text).toContain('El concurso finalizó: ya no se registran envíos a mano. Los de Codeforces hechos entre el inicio y el fin todavía se pueden verificar.');
  });

  it('disables "Registrar envío" for a solved problem with an explanation and keeps the others enabled', async () => {
    const { root } = await open('/concursos/1/10');
    const buttons = Array.from(root.querySelectorAll('ul[aria-label="Problemas del concurso"] li')).map(
      (row) => Array.from(row.querySelectorAll('button')).find((b) => b.textContent?.includes('Registrar envío'))!,
    );
    expect(buttons.map((b) => b.disabled)).toEqual([true, false, false, false]);
    expect(buttons[0].getAttribute('aria-description')).toBe('Ya resolviste este problema');
    expect(buttons[0].getAttribute('title')).toBe('Ya resolviste este problema');
    expect(buttons[1].hasAttribute('aria-description')).toBe(false);
  });

  it('disables registering submissions while the contest is PROGRAMADA', async () => {
    const { root } = await open('/concursos/1/10', 'PROGRAMADA');
    const buttons = Array.from(root.querySelectorAll('ul[aria-label="Problemas del concurso"] button')).filter(
      (b) => b.textContent?.includes('Registrar envío'),
    ) as HTMLButtonElement[];
    expect(buttons.length).toBe(4);
    expect(buttons.every((b) => b.disabled)).toBe(true);
    expect(root.querySelector('header')!.textContent).toContain('Empieza en');
  });

  it('renders the ICPC-style standings: balloons from the API, attempts/minute cells, star, totals and my row', async () => {
    const { root } = await open('/concursos/1/10?tab=clasificacion');
    const table = root.querySelector('table[aria-label="Clasificación del concurso"]')!;
    const header = table.querySelector('thead')!.textContent!;
    expect(header).toContain('Pen.');
    ['A', 'B', 'C', 'D'].forEach((letter) => expect(header).toContain(letter));
    const balloons = Array.from(table.querySelectorAll<HTMLElement>('thead .sb-balloon')).map((b) => b.style.backgroundColor);
    expect(balloons).toEqual(['rgb(239, 68, 68)', 'rgb(34, 197, 94)', 'rgb(59, 130, 246)', 'rgb(234, 179, 8)']);
    const rows = table.querySelectorAll('tbody tr');
    const ana = Array.from(rows[0].querySelectorAll('td')).map((td) => td.textContent!.trim());
    expect(ana[0]).toBe('1');
    expect(ana.slice(1, 5)).toEqual(['1/25★', '3/60', '3/-', '1/?']);
    expect(ana.slice(5)).toEqual(['2', '85']);
    expect(rows[0].querySelector('th')!.textContent).toContain('Ana Perez');
    expect(rows[0].getAttribute('aria-current')).toBe('true');
    expect(rows[1].getAttribute('aria-current')).toBeNull();
    expect(rows[0].querySelectorAll('td')[1].getAttribute('aria-label')).toBe(
      'A: aceptado en el intento 1, minuto 25, primero en resolverlo',
    );
  });

  it('shows the frozen banner when the scoreboard is frozen for me', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/concursos/1/10?tab=clasificacion', ConcursoDetalle);
    teamRequest(http).flush(TEAMS);
    competitionsRequest(http, 1).flush({ teamId: 1, total: 1, items: [competitionItem(10, 'Contest A', 'EN_CURSO', iso(-HOUR), iso(HOUR))] });
    assignedRequest(http, 1).flush(assignedBody());
    http.expectOne('/api/competitions/10/standings').flush({ ...STANDINGS, frozen: true, freezeStartsAt: iso(-1000) });
    http.expectOne('/api/analytics/teams/1/progress/me').flush({ userId: 7 });
    harness.detectChanges();
    expect((harness.routeNativeElement as HTMLElement).textContent).toMatch(/Marcador congelado desde \d{2}:\d{2}/);
  });

  it('shows points instead of penalty for IOI contests', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/concursos/1/10?tab=clasificacion', ConcursoDetalle);
    teamRequest(http).flush(TEAMS);
    competitionsRequest(http, 1).flush({ teamId: 1, total: 1, items: [competitionItem(10, 'Contest A', 'EN_CURSO', iso(-HOUR), iso(HOUR))] });
    assignedRequest(http, 1).flush(assignedBody());
    http.expectOne('/api/competitions/10/standings').flush({ ...STANDINGS, penaltyRule: 'IOI_POINTS' });
    http.expectOne('/api/analytics/teams/1/progress/me').flush({}, { status: 500, statusText: 'Error' });
    harness.detectChanges();
    const root = harness.routeNativeElement as HTMLElement;
    expect(root.querySelector('thead')!.textContent).toContain('Puntos');
    expect(root.querySelector('header')!.textContent).toContain('IOI (puntos)');
    expect(root.querySelector('tr[aria-current="true"]')).toBeNull();
  });

  it('links the group tab to the team ranking and the progress tab to my team progress', async () => {
    const group = await open('/concursos/1/10?tab=grupo');
    const ranking = group.root.querySelector<HTMLAnchorElement>('a[href="/ranking?teamId=1"]');
    expect(ranking).not.toBeNull();
  });

  it('shows my progress in the contest by status', async () => {
    const { root } = await open('/concursos/1/10?tab=progreso');
    expect(root.textContent).toContain('1/4');
    expect(root.querySelector('a[href="/progreso/equipos?teamId=1"]')).not.toBeNull();
    expect(root.textContent).toMatch(/Resueltos\s*1/);
    expect(root.textContent).toMatch(/Pendientes de verificación\s*1/);
  });

  it('changes the tab through the tab query param', async () => {
    const { harness, root } = await open('/concursos/1/10');
    Array.from(root.querySelectorAll<HTMLAnchorElement>('[role="tab"]'))
      .find((a) => a.textContent?.includes('Clasificación'))!
      .click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toContain('tab=clasificacion');
  });

  it('shows a friendly no-access message when the team membership is not ACTIVO', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/concursos/3/30', ConcursoDetalle);
    teamRequest(http).flush(TEAMS);
    harness.detectChanges();
    const root = harness.routeNativeElement as HTMLElement;
    expect(root.textContent).toContain('No tienes acceso a este concurso');
    expect(root.querySelector('a[href="/concursos"]')).not.toBeNull();
    http.expectNone((r) => r.url === '/api/competitions');
  });

  it('shows the no-access message when the contest is not in the team', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/concursos/1/99', ConcursoDetalle);
    teamRequest(http).flush(TEAMS);
    competitionsRequest(http, 1).flush({ teamId: 1, total: 1, items: [competitionItem(10, 'Contest A', 'EN_CURSO', iso(-HOUR), iso(HOUR))] });
    assignedRequest(http, 1).flush(assignedBody());
    harness.detectChanges();
    expect((harness.routeNativeElement as HTMLElement).textContent).toContain('No tienes acceso a este concurso');
  });

  it('makes the whole problem row open the problem detail and keeps Codeforces as a separate link', async () => {
    const { root } = await open('/concursos/1/10');
    const row = root.querySelectorAll('ul[aria-label="Problemas del concurso"] li')[0];
    const main = row.querySelector<HTMLAnchorElement>('a.kl-row-link')!;
    expect(main.getAttribute('href')).toBe('/practicante/problemas-asignados/detalle/101?teamId=1');
    const external = row.querySelector<HTMLAnchorElement>('a.kl-row-action[href="https://codeforces.com/contest/1850/problem/A"]')!;
    expect(external.target).toBe('_blank');
  });

  it('tints the problem letter with the balloon color of the standings', async () => {
    const { root } = await open('/concursos/1/10');
    const dot = root.querySelector<HTMLElement>('ul[aria-label="Problemas del concurso"] li .rounded-full')!;
    expect(dot.style.backgroundColor).toBe('rgb(239, 68, 68)');
  });

  describe('private contests', () => {
    async function openLocked() {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/concursos/1/10', ConcursoDetalle);
      teamRequest(http).flush(TEAMS);
      competitionsRequest(http, 1).flush({
        teamId: 1,
        total: 1,
        items: [{ ...competitionItem(10, 'Contest A', 'EN_CURSO', iso(-HOUR), iso(HOUR)), requiresKey: true, hasAccess: false }],
      });
      assignedRequest(http, 1).flush({ teamId: 1, total: 0, items: [] });
      harness.detectChanges();
      return { harness, root: harness.routeNativeElement as HTMLElement };
    }

    it('asks for the key when the contest requires it and the viewer has no access', async () => {
      const { root } = await openLocked();
      expect(root.textContent).toContain('Concurso privado');
      expect(root.querySelector('input[aria-label="Clave de acceso"]')).not.toBeNull();
      http.expectNone('/api/competitions/10/standings');
    });

    it('shows the invalid key message inline and stays locked', async () => {
      const { harness, root } = await openLocked();
      const input = root.querySelector<HTMLInputElement>('input[aria-label="Clave de acceso"]')!;
      input.value = 'mala';
      input.dispatchEvent(new Event('input'));
      root.querySelector('form')!.dispatchEvent(new Event('submit'));
      const post = http.expectOne('/api/competitions/10/access');
      expect(post.request.body).toEqual({ accessKey: 'mala' });
      post.flush(
        { message: 'La clave de acceso es incorrecta', code: 'CONTEST_KEY_INVALID' },
        { status: 403, statusText: 'Forbidden' },
      );
      harness.detectChanges();
      expect(root.querySelector('[role="alert"]')!.textContent).toContain('La clave de acceso es incorrecta');
      expect(root.querySelector('input[aria-label="Clave de acceso"]')).not.toBeNull();
    });

    it('reloads the contest once the key is accepted', async () => {
      const { harness, root } = await openLocked();
      const input = root.querySelector<HTMLInputElement>('input[aria-label="Clave de acceso"]')!;
      input.value = 'buena';
      input.dispatchEvent(new Event('input'));
      root.querySelector('form')!.dispatchEvent(new Event('submit'));
      http.expectOne('/api/competitions/10/access').flush({ competitionId: 10, hasAccess: true });
      teamRequest(http).flush(TEAMS);
      competitionsRequest(http, 1).flush({
        teamId: 1,
        total: 1,
        items: [{ ...competitionItem(10, 'Contest A', 'EN_CURSO', iso(-HOUR), iso(HOUR)), requiresKey: true, hasAccess: true }],
      });
      assignedRequest(http, 1).flush(assignedBody());
      http.expectOne('/api/competitions/10/standings').flush(STANDINGS);
      http.expectOne('/api/analytics/teams/1/progress/me').flush({ userId: 7 });
      harness.detectChanges();
      expect(root.querySelector('ul[aria-label="Problemas del concurso"]')).not.toBeNull();
      expect(root.querySelector('input[aria-label="Clave de acceso"]')).toBeNull();
    });

    it('asks for the key when the standings answer 403 CONTEST_KEY_REQUIRED', async () => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/concursos/1/10?tab=clasificacion', ConcursoDetalle);
      teamRequest(http).flush(TEAMS);
      competitionsRequest(http, 1).flush({ teamId: 1, total: 1, items: [competitionItem(10, 'Contest A', 'EN_CURSO', iso(-HOUR), iso(HOUR))] });
      assignedRequest(http, 1).flush(assignedBody());
      http
        .expectOne('/api/competitions/10/standings')
        .flush({ code: 'CONTEST_KEY_REQUIRED', message: 'x' }, { status: 403, statusText: 'Forbidden' });
      harness.detectChanges();
      expect((harness.routeNativeElement as HTMLElement).querySelector('input[aria-label="Clave de acceso"]')).not.toBeNull();
    });
  });

  it('asks to reload, without blaming the coach, when the start time has passed', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/concursos/1/10', ConcursoDetalle);
    teamRequest(http).flush(TEAMS);
    competitionsRequest(http, 1).flush({ teamId: 1, total: 1, items: [competitionItem(10, 'Contest A', 'PROGRAMADA', iso(-HOUR), iso(HOUR))] });
    assignedRequest(http, 1).flush(assignedBody('PROGRAMADA'));
    http.expectOne('/api/competitions/10/standings').flush({ ...STANDINGS, status: 'PROGRAMADA' });
    http.expectOne('/api/analytics/teams/1/progress/me').flush({ userId: 7 });
    harness.detectChanges();
    const header = (harness.routeNativeElement as HTMLElement).querySelector('header')!.textContent!;
    expect(header).toContain('Ya es la hora de inicio: recarga la página para ver el estado');
    expect(header).not.toContain('coach');
    expect(header).not.toContain('0 min 00 s');
  });

  it('says the contest ended and blocks registering submissions when it is FINALIZADA', async () => {
    const { root } = await open('/concursos/1/10', 'FINALIZADA');
    expect(root.querySelector('header')!.textContent).toContain('Concurso finalizado');
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('ul[aria-label="Problemas del concurso"] button'));
    expect(buttons.length).toBe(4);
    expect(buttons.every((b) => b.disabled)).toBe(true);
    expect(buttons[1].getAttribute('title')).toContain('ya no se registran envíos');
  });
});
