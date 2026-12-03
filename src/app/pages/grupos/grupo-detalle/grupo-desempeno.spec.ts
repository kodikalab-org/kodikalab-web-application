import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_URL } from '../../../core/api';
import { Session } from '../../../core/session';
import { GrupoResumen } from './grupo-resumen';

const URL = '/api/analytics/teams/7/summary';
const GRUPO = { groupId: 7, name: 'Grafos', description: null, expectedLevel: 'INTERMEDIO', maxCapacity: 10, sessionSchedule: null, visibility: 'PUBLICO', status: 'ACTIVO', activeMembers: 3 };

describe('Resumen de desempeño del Grupo (US-17)', () => {
  let http: HttpTestingController;

  function abrir(coach: boolean) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_URL, useValue: '/api' }] });
    TestBed.inject(Session).account.set({ token: 't', email: 'a@b.pe', role: coach ? 'COACH' : 'PRACTICANTE', expiresAt: Date.now() + 1e6 });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(GrupoResumen);
    fixture.componentRef.setInput('grupo', GRUPO);
    fixture.componentRef.setInput('coach', coach);
    const root = fixture.nativeElement as HTMLElement;
    const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
    return { root, settle };
  }
  afterEach(() => { http.verify(); TestBed.inject(Session).logout(); });

  it('el coach dueño ve métricas, avances y aspectos por reforzar con su evidencia', async () => {
    const { root, settle } = abrir(true);
    await settle();
    http.expectOne(URL).flush({
      status: 'OK', period: 'Últimos 30 días',
      confirmed: [{ title: 'Resolución constante', evidence: '9 de 12 integrantes' }], needsEvidence: [],
      strengths: [{ topic: 'Grafos', evidence: '85 % resuelto' }], toReinforce: [{ topic: 'DP', evidence: '30 % resuelto' }],
      unavailable: [], metrics: { activeMembers: 12, solvedProblems: 48 },
    });
    await settle();
    const texto = root.textContent!;
    for (const t of ['Resumen de desempeño', 'Últimos 30 días', 'Integrantes activos', '48', 'Grafos', 'Evidencia: 85 % resuelto', 'DP', 'Evidencia: 30 % resuelto']) expect(texto).toContain(t);
    expect(texto).not.toContain('Actividad limitada');
  });

  it('con actividad limitada advierte el alcance y separa confirmadas de las que requieren evidencia', async () => {
    const { root, settle } = abrir(true);
    await settle();
    http.expectOne(URL).flush({
      status: 'LIMITED_ACTIVITY', period: null,
      confirmed: [{ title: 'Dos integrantes resolvieron problemas' }], needsEvidence: [{ title: 'Posible debilidad en geometría', evidence: '1 intento' }],
      strengths: [], toReinforce: [], unavailable: ['Intentos del último mes'], metrics: {},
    });
    await settle();
    expect(root.textContent).toContain('Actividad limitada');
    expect(root.querySelector('ul[aria-label="Observaciones confirmadas"]')?.textContent).toContain('Dos integrantes resolvieron problemas');
    expect(root.querySelector('ul[aria-label="Observaciones confirmadas"]')?.textContent).not.toContain('geometría');
    expect(root.querySelector('ul[aria-label="Requieren más evidencia"]')?.textContent).toContain('Posible debilidad en geometría');
    expect(root.querySelector('ul[aria-label="Información no disponible"]')?.textContent).toContain('Intentos del último mes');
  });

  it('sin datos no concluye nada, lista lo no disponible y no muestra secciones de conclusiones', async () => {
    const { root, settle } = abrir(true);
    await settle();
    http.expectOne(URL).flush({ status: 'NO_DATA', confirmed: [], needsEvidence: [], strengths: [], toReinforce: [], unavailable: ['Problemas asignados', 'Intentos'], metrics: {} });
    await settle();
    expect(root.textContent).toContain('Todavía no hay datos suficientes');
    expect(root.querySelector('ul[aria-label="Información no disponible"]')?.textContent).toContain('Problemas asignados');
    expect(root.textContent).not.toContain('Por reforzar');
  });

  it('un error conserva el estado y permite reintentar', async () => {
    const { root, settle } = abrir(true);
    await settle();
    http.expectOne(URL).flush({ message: 'x' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('Solo el coach dueño');
    ([...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement).click();
    http.expectOne(URL).flush({ status: 'OK', confirmed: [], needsEvidence: [], strengths: [], toReinforce: [], unavailable: [], metrics: {} });
    await settle();
    expect(root.querySelector('[role=alert]')).toBeNull();
  });

  it('quien no es el coach dueño no pide el resumen', async () => {
    const { root, settle } = abrir(false);
    await settle();
    http.expectNone(URL);
    expect(root.textContent).not.toContain('Resumen de desempeño');
  });
});
