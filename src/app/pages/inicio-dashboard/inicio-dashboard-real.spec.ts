import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ProfileApi } from '../../core/profile-api';
import { Session } from '../../core/session';
import { InicioDashboard } from './inicio-dashboard';

const BASE = 'http://localhost:8080/api';

const membership = (groupId: number) => ({
  groupId, name: `Grupo ${groupId}`, description: null, expectedLevel: null, maxCapacity: null,
  sessionSchedule: null, status: 'ACTIVO', visibility: 'PUBLICO',
  membership: { membershipId: groupId, status: 'ACTIVO', teamRole: 'MIEMBRO', joinedAt: null, leftAt: null },
});
const assigned = (id: number, title: string, status: string) => ({
  competitionProblemId: id, letter: 'A', score: null, assignedAt: '2026-11-01T00:00:00Z', status, attemptCount: 0,
  problem: { id, title, url: null, sourcePlatform: 'Codeforces', sourceCode: null, difficultyRating: '800', topics: ['Grafos'] },
  competition: { id: 1, name: 'Simulacro', status: 'EN_CURSO', startsAt: null, endsAt: null },
});
const coachGroup = (groupId: number) => ({
  groupId, name: `Grupo ${groupId}`, description: null, expectedLevel: null, maxCapacity: 20,
  sessionSchedule: null, status: 'ACTIVO', visibility: 'PUBLICO', invitationCode: 'A1B2C3D4E5F6',
  activeMembers: 2, pendingRequests: 1,
});
const contest = (id: number, status: string) => ({
  id, eventName: `Concurso ${id}`, status, startsAt: '2026-12-05T19:00:00', endsAt: '2026-12-05T21:00:00', problemsCount: 3,
});

describe('InicioDashboard with real accounts', () => {
  async function setup(url: string, prepare: () => void = () => {}) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'inicio', component: InicioDashboard, data: { coach: false } },
          { path: 'coach/inicio', component: InicioDashboard, data: { coach: true } },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    prepare();
    const harness = await RouterTestingHarness.create(url);
    harness.detectChanges();
    const root = harness.routeNativeElement!;
    const section = (label: string) => root.querySelector(`[aria-label="${label}"]`)!;
    const hrefs = (el: Element) => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    const settle = async () => { harness.detectChanges(); await harness.fixture.whenStable(); harness.detectChanges(); };
    return { harness, root, section, hrefs, settle, http: TestBed.inject(HttpTestingController) };
  }
  afterEach(() => { TestBed.inject(Session).logout(); TestBed.inject(ProfileApi).reset(); });

  it('feeds problems, topic progress, contests and rating from the real APIs and links to real pages', async () => {
    const { root, section, hrefs, settle, http } = await setup('/inicio', () =>
      TestBed.inject(ProfileApi).profile.set({ role: 'PRACTICANTE', email: 'a@b.pe', codigoEstudiante: '1', carrera: 'C',
        cicloAcademico: 1, nivelCompetitivo: 'INTERMEDIO', codeforcesHandle: 'cf', codeforcesRating: 1534,
        atcoderHandle: null, vjudgeHandle: null }));
    http.expectOne(`${BASE}/teams/me`).flush([membership(1)]);
    http.expectOne(`${BASE}/problems/assigned?teamId=1`).flush({ teamId: 1, total: 2, items: [
      assigned(9, 'Camino mínimo', 'SIN_INTENTOS'), assigned(8, 'Suma de prefijos', 'RESUELTO')] });
    http.expectOne(`${BASE}/analytics/teams/1/progress/me/topics`).flush({
      teamId: 1, membershipId: 1, userId: 1, assignedProblems: 4, solvedProblems: 1, unclassifiedProblems: 0,
      reinforcementCriterion: 'x', topics: [{ topicId: 1, topicName: 'Grafos', assignedProblems: 4, solvedProblems: 1,
        unsolvedProblems: 3, pendingProblems: 0, coveragePercentage: 25, status: 'EN_PROGRESO', needsReinforcement: true }] });
    http.expectOne(`${BASE}/competitions?teamId=1`).flush({ teamId: 1, total: 2, items: [contest(5, 'PROGRAMADA'), contest(6, 'FINALIZADA')] });
    await settle();

    const problemas = section('Problemas para ti');
    expect(problemas.textContent).toContain('Camino mínimo');
    expect(hrefs(problemas)).toContain('/practicante/problemas-asignados/detalle/9');
    expect(hrefs(problemas)).toContain('/practicante/problemas-asignados');
    expect(root.querySelector('a[href="/practicante/problemas-asignados"]')!.textContent).toContain('Resolver problema');

    const progreso = section('Progreso por tema');
    expect(progreso.querySelector('[role="progressbar"][aria-label="Grafos"]')?.getAttribute('aria-valuenow')).toBe('25');
    expect(hrefs(progreso)).toContain('/progreso');

    const competencias = section('Próximas competencias');
    expect(competencias.textContent).toContain('Concurso 5');
    expect(competencias.textContent).not.toContain('Concurso 6');
    expect(hrefs(competencias)).toContain('/concursos');

    expect(root.querySelector('[aria-label="Resumen de actividad"]')!.textContent).toContain('1534');
    expect(root.textContent).not.toContain('próximamente');
    expect(root.textContent).not.toContain('Pendiente de integración');
  });

  it('lets the coach open every group and the contests from the real data', async () => {
    const { root, section, hrefs, settle, http } = await setup('/coach/inicio');
    http.expectOne(`${BASE}/teams/me`).flush([coachGroup(3)]);
    http.expectOne(`${BASE}/competitions?teamId=3`).flush({ teamId: 3, total: 1, items: [contest(7, 'EN_CURSO')] });
    await settle();
    expect(hrefs(section('Mis equipos'))).toContain('/grupos');
    expect(section('Próximas competencias').textContent).toContain('Concurso 7');
    expect(root.querySelector('[aria-label="Resumen de actividad"]')!.textContent).toContain('Programadas');
    expect(root.textContent).not.toContain('próximamente');
  });

  it('keeps the demo of /inicio as before and routes its calls to action to real pages', async () => {
    const { root, section, hrefs } = await setup('/inicio', () => TestBed.inject(Session).demo.set('PRACTICANTE'));
    expect(root.textContent).toContain('569');
    expect(root.textContent).toContain('Suma de intervalos');
    expect(section('Próximas competencias').textContent).toContain('Simulacro semanal');
    expect(root.querySelectorAll('[role="progressbar"]').length).toBe(4);
    expect(hrefs(section('Problemas para ti'))).toContain('/practicante/problemas-asignados');
    expect(root.textContent).not.toContain('próximamente');
  });
});
