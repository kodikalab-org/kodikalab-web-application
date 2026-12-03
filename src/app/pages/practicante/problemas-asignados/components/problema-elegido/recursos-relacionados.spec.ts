import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_URL } from '../../../../../core/api';
import { Session } from '../../../../../core/session';
import { RecursosRelacionados } from './recursos-relacionados';

const hit = (title: string, extra = {}) => ({ documentId: title, title, source: 'Fuente', topics: ['Grafos'], difficulty: 'INTERMEDIO', page: 10, snippet: `Fragmento de ${title}`, score: 0.5, ...extra });
const PROBLEM = { title: 'Camino mínimo', topics: ['Grafos', 'Caminos mínimos'], difficulty: 'INTERMEDIO' };

describe('RecursosRelacionados (US-19)', () => {
  let http: HttpTestingController;

  function abrir(teamId: number | null = 12) {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_URL, useValue: '/api' }] });
    TestBed.inject(Session).account.set({ token: 't', email: 'a@b.pe', role: 'PRACTICANTE', expiresAt: Date.now() + 1e6 });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(RecursosRelacionados);
    fixture.componentRef.setInput('competitionProblemId', 51);
    fixture.componentRef.setInput('teamId', teamId);
    const root = fixture.nativeElement as HTMLElement;
    const settle = async () => { fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
    const boton = (texto: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(texto)) as HTMLButtonElement;
    const pedido = () => http.expectOne((r) => r.url === '/api/knowledge/resources/for-problem/51');
    return { root, settle, boton, pedido, fixture };
  }
  afterEach(() => { http.verify(); TestBed.inject(Session).logout(); });

  it('no consulta hasta que el practicante lo pide y envía el equipo', async () => {
    const { root, settle, boton, pedido } = abrir();
    await settle();
    http.expectNone('/api/knowledge/resources/for-problem/51');
    await settle();
    boton('Buscar recursos relacionados').click();
    const p = pedido();
    expect(p.request.params.get('teamId')).toBe('12');
    p.flush({ problem: PROBLEM, direct: [hit('Handbook')], related: [], status: 'OK' });
    await settle();
    expect(root.textContent).toContain('Grafos, Caminos mínimos');
    expect(root.textContent).toContain('Intermedio');
    expect(root.querySelectorAll('ul[aria-label="Coincidencias directas"] li')).toHaveLength(1);
    expect(root.querySelector('ul[aria-label="Temas relacionados"]')).toBeNull();
  });

  it('diferencia las coincidencias directas de los temas relacionados y explica la relación', async () => {
    const { root, settle, boton, pedido } = abrir();
    await settle();
    boton('Buscar recursos relacionados').click();
    pedido().flush({
      problem: PROBLEM,
      direct: [hit('Handbook')],
      related: [hit('Colas y BFS', { relatedTopic: 'Estructuras de datos', reason: 'refuerza la cola que usa BFS' })],
      status: 'OK',
    });
    await settle();
    const directos = root.querySelector('ul[aria-label="Coincidencias directas"]')!;
    const relacionados = root.querySelector('ul[aria-label="Temas relacionados"]')!;
    expect(directos.textContent).toContain('Handbook');
    expect(directos.textContent).not.toContain('Colas y BFS');
    expect(relacionados.textContent).toContain('Colas y BFS');
    expect(relacionados.textContent).toContain('Estructuras de datos');
    expect(relacionados.textContent).toContain('refuerza la cola que usa BFS');
    expect(root.textContent).toContain('No son coincidencias directas');
  });

  it('NO_DIRECT_MATCH informa que no hay coincidencias directas y propone temas relacionados', async () => {
    const { root, settle, boton, pedido } = abrir();
    await settle();
    boton('Buscar recursos relacionados').click();
    pedido().flush({ problem: PROBLEM, direct: [], related: [hit('Colas y BFS', { relatedTopic: 'Colas', reason: 'estructura auxiliar' })], status: 'NO_DIRECT_MATCH' });
    await settle();
    expect(root.textContent).toContain('No hay materiales vinculados directamente');
    expect(root.querySelectorAll('ul[aria-label="Coincidencias directas"] li')).toHaveLength(0);
    expect(root.querySelector('ul[aria-label="Temas relacionados"]')?.textContent).toContain('estructura auxiliar');
  });

  it('UNAVAILABLE no muestra resultados, informa y permite reintentar', async () => {
    const { root, settle, boton, pedido } = abrir(null);
    await settle();
    boton('Buscar recursos relacionados').click();
    const p = pedido();
    expect(p.request.params.has('teamId')).toBe(false);
    p.flush({ problem: null, direct: [hit('Ajeno')], related: [hit('Otro')], status: 'UNAVAILABLE' });
    await settle();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('No pudimos completar la búsqueda');
    expect(root.textContent).not.toContain('Ajeno');
    expect(root.textContent).not.toContain('Otro');
    boton('Reintentar').click();
    pedido().flush({ problem: PROBLEM, direct: [hit('Handbook')], related: [], status: 'OK' });
    await settle();
    expect(root.textContent).toContain('Handbook');
    expect(root.querySelector('[role=alert]')).toBeNull();
  });

  it('un 503 KNOWLEDGE_UNAVAILABLE muestra el error con Reintentar y ningún resultado', async () => {
    const { root, settle, boton, pedido } = abrir();
    await settle();
    boton('Buscar recursos relacionados').click();
    pedido().flush({ message: 'x', code: 'KNOWLEDGE_UNAVAILABLE' }, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('No pudimos completar la búsqueda');
    expect(root.querySelectorAll('li')).toHaveLength(0);
    expect(boton('Reintentar')).toBeDefined();
  });
});
