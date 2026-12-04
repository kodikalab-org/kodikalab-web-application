import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { privateRoutes } from '../../../../app.routes';
import { API_URL } from '../../../../core/api';
import { COACH_CONCURSOS_ROUTES } from '../coach-concursos.routes';
import { ConcursoMarcador } from './concurso-marcador';

const STANDINGS = {
  competitionId: 30, teamId: 7, eventName: 'Maratón', status: 'EN_CURSO', penaltyRule: 'ICPC_20_MIN',
  startsAt: null, endsAt: null, frozen: false, freezeStartsAt: null, liveView: true,
  problems: [{ competitionProblemId: 1, letter: 'A', title: 'Suma', score: null, balloonColor: '#EF4444' }],
  rows: [{
    position: 1, userId: 8, fullName: 'Ana Perez', solved: 1, score: 0, penaltyMinutes: 25,
    cells: [{ result: 'RESUELTO', attempts: 1, minutes: 25, firstSolve: true }],
  }],
};

describe('Marcador del concurso (coach)', () => {
  let http: HttpTestingController;

  async function open(url = '/coach/concursos/30/marcador') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'coach/concursos/:competitionId/marcador', component: ConcursoMarcador },
          { path: '**', children: [] },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: '/api' },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    await TestBed.inject(Router).navigateByUrl(url);
    harness.detectChanges();
    const root = harness.routeNativeElement as HTMLElement;
    const answer = (body: object, options?: { status: number; statusText: string }) => {
      http.expectOne('/api/competitions/30/standings').flush(body, options);
      harness.detectChanges();
    };
    const button = (label: string) =>
      [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(label));
    return { harness, root, answer, button };
  }

  afterEach(() => http.verify());

  it('shows the scoreboard of the competition with a way back to the contests of its group', async () => {
    const { root, answer } = await open();
    answer(STANDINGS);
    expect(root.querySelector('kl-scoreboard')?.textContent).toContain('Ana Perez');
    const back = [...root.querySelectorAll('a')].find((a) => a.textContent?.includes('Volver a concursos'));
    expect(back?.getAttribute('href')).toBe('/coach/concursos?teamId=7');
    const official = [...root.querySelectorAll('a')].find((a) => a.textContent?.includes('Resultado oficial'));
    expect(official?.getAttribute('href')).toBe('/coach/competencias?teamId=7&competitionId=30');
  });

  it('reads the scoreboard again on demand', async () => {
    const { root, answer, button } = await open();
    answer(STANDINGS);
    button('Actualizar')!.click();
    answer({ ...STANDINGS, eventName: 'Maratón final', status: 'FINALIZADA' });
    expect(root.textContent).toContain('Maratón final');
  });

  for (const status of [403, 404]) {
    it(`denies the page without a scoreboard when the server answers ${status}`, async () => {
      const { root, answer, button } = await open();
      answer({ message: 'No tiene autorización' }, { status, statusText: 'Denied' });
      expect(root.querySelector('[role="alert"]')?.textContent).toContain('No puedes ver este marcador');
      expect(root.querySelector('kl-scoreboard')).toBeNull();
      expect(button('Reintentar')).toBeUndefined();
    });
  }

  it('offers a retry when the scoreboard cannot be read', async () => {
    const { root, answer, button } = await open();
    answer({}, { status: 503, statusText: 'Unavailable' });
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('No pudimos conectar');
    button('Reintentar')!.click();
    answer(STANDINGS);
    expect(root.querySelector('kl-scoreboard')).not.toBeNull();
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it('does not query the server for an invalid identifier', async () => {
    const { root } = await open('/coach/concursos/abc/marcador');
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('No puedes ver este marcador');
  });

  it('is declared under the coach-only contest routes', () => {
    expect(privateRoutes.find((route) => route.path === 'coach/concursos')?.data?.['role']).toBe('COACH');
    expect(privateRoutes.find((route) => route.path === 'coach/concursos')?.canActivate?.length).toBe(1);
    expect(COACH_CONCURSOS_ROUTES[0].children?.map((route) => route.path)).toContain(':competitionId/marcador');
  });
});
