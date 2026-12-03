import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_URL } from '../../core/api';
import { Session } from '../../core/session';
import { RecursosAcademicos } from './recursos-academicos';

const HIT = {
  documentId: 5, title: 'Handbook de grafos', source: 'Antti Laaksonen', topics: ['Grafos', 'Caminos mínimos'],
  difficulty: 'INTERMEDIO', page: 85, snippet: 'BFS recorre el grafo por niveles.', score: 0.8,
};
const DOC = { documentId: 5, type: 'RECURSO', title: 'Handbook de grafos', source: 'handbook.pdf', topics: ['Grafos'], difficulty: 'INTERMEDIO', chunks: 40, uploadedBy: { id: 1, fullName: 'Coach Uno' }, createdAt: null };

describe('Recursos académicos (RAG)', () => {
  let http: HttpTestingController;

  async function abrir(role: 'COACH' | 'PRACTICANTE') {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'recursos', component: RecursosAcademicos }]), provideHttpClient(), provideHttpClientTesting(), { provide: API_URL, useValue: '/api' }],
    });
    TestBed.inject(Session).account.set({ token: 't', email: 'a@b.pe', role, expiresAt: Date.now() + 1e6 });
    http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/recursos', RecursosAcademicos);
    const root = harness.routeNativeElement as HTMLElement;
    const settle = async () => { harness.detectChanges(); await harness.fixture.whenStable(); harness.detectChanges(); };
    return { root, settle };
  }
  const buscar = (u = '/api/knowledge/resources') => http.expectOne((r) => r.url === u && r.method === 'GET');
  const boton = (root: HTMLElement, texto: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(texto)) as HTMLButtonElement;

  afterEach(() => { http.verify(); TestBed.inject(Session).logout(); });

  it('busca con texto, tema y dificultad y muestra título, fuente, página, temas y fragmento', async () => {
    const { root, settle } = await abrir('PRACTICANTE');
    buscar().flush([]);
    await settle();
    expect(root.textContent).toContain('Todavía no hay recursos en el catálogo');
    expect(root.textContent).not.toContain('Maqueta');
    expect(root.textContent).not.toContain('Variantes de demostración');

    const campos = root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('form input, form select');
    const [texto, tema, dificultad] = [campos[0], campos[1], campos[2]];
    texto.value = 'bfs'; texto.dispatchEvent(new Event('input'));
    tema.value = 'Grafos'; tema.dispatchEvent(new Event('input'));
    dificultad.value = 'INTERMEDIO'; dificultad.dispatchEvent(new Event('change'));
    await settle();
    root.querySelector('form')!.dispatchEvent(new Event('submit'));
    const pedido = buscar();
    expect(pedido.request.params.get('query')).toBe('bfs');
    expect(pedido.request.params.get('topic')).toBe('Grafos');
    expect(pedido.request.params.get('difficulty')).toBe('INTERMEDIO');
    pedido.flush([HIT]);
    await settle();
    expect(root.querySelectorAll('li.kl-row')).toHaveLength(1);
    for (const t of ['Handbook de grafos', 'Antti Laaksonen', 'p. 85', 'Caminos mínimos', 'Intermedio', 'BFS recorre el grafo por niveles.']) expect(root.textContent).toContain(t);
  });

  it('informa que la búsqueda no pudo completarse y permite reintentar', async () => {
    const { root, settle } = await abrir('PRACTICANTE');
    buscar().flush({ message: 'x', code: 'KNOWLEDGE_UNAVAILABLE' }, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('No pudimos completar la búsqueda');
    expect(root.querySelectorAll('li.kl-row')).toHaveLength(0);
    boton(root, 'Reintentar').click();
    buscar().flush([HIT]);
    await settle();
    expect(root.textContent).toContain('Handbook de grafos');
    expect(root.querySelector('[role=alert]')).toBeNull();
  });

  it('el practicante no ve subir ni eliminar y no pide los documentos', async () => {
    const { root, settle } = await abrir('PRACTICANTE');
    buscar().flush([HIT]);
    await settle();
    expect(root.textContent).not.toContain('Agregar recurso');
    expect(root.textContent).not.toContain('Mis recursos');
    expect(boton(root, 'Eliminar')).toBeUndefined();
  });

  it('el coach sube un PDF por multipart con título, temas y dificultad y refresca su lista', async () => {
    const { root, settle } = await abrir('COACH');
    buscar().flush([]);
    http.expectOne((r) => r.url === '/api/knowledge/documents' && r.method === 'GET' && r.params.get('type') === 'RECURSO').flush([]);
    await settle();
    expect(root.textContent).toContain('Todavía no subiste recursos');

    const archivo = new File(['%PDF-1.4'], 'handbook.pdf', { type: 'application/pdf' });
    const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [archivo] });
    input.dispatchEvent(new Event('change'));
    const titulo = root.querySelector<HTMLInputElement>('input[name=titulo]')!;
    titulo.value = 'Handbook de grafos'; titulo.dispatchEvent(new Event('input'));
    boton(root, 'Grafos').click();
    await settle();
    root.querySelector('aside form')!.dispatchEvent(new Event('submit'));
    const subida = http.expectOne((r) => r.url === '/api/knowledge/documents' && r.method === 'POST');
    const form = subida.request.body as FormData;
    expect((form.get('file') as File).name).toBe('handbook.pdf');
    expect(form.get('title')).toBe('Handbook de grafos');
    expect(form.getAll('topics')).toEqual(['Grafos']);
    expect(form.get('difficulty')).toBe('INTERMEDIO');
    subida.flush(DOC);
    http.expectOne((r) => r.url === '/api/knowledge/documents' && r.method === 'GET').flush([DOC]);
    await settle();
    expect(root.textContent).toContain('se agregó al catálogo');
    expect(root.querySelector('aside ul')?.textContent).toContain('Handbook de grafos');
  });

  it('valida el formulario antes de enviar y traduce 413 y 503', async () => {
    const { root, settle } = await abrir('COACH');
    buscar().flush([]);
    http.expectOne((r) => r.url === '/api/knowledge/documents' && r.method === 'GET').flush([]);
    await settle();
    root.querySelector('aside form')!.dispatchEvent(new Event('submit'));
    await settle();
    expect(root.querySelector('aside [role=alert]')?.textContent).toContain('Elige un archivo PDF');

    const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.pdf', { type: 'application/pdf' })] });
    input.dispatchEvent(new Event('change'));
    const titulo = root.querySelector<HTMLInputElement>('input[name=titulo]')!;
    titulo.value = 'A'; titulo.dispatchEvent(new Event('input'));
    boton(root, 'Grafos').click();
    await settle();
    for (const [status, texto] of [[413, '20 MB'], [503, 'No pudimos completar la búsqueda']] as const) {
      root.querySelector('aside form')!.dispatchEvent(new Event('submit'));
      http.expectOne((r) => r.method === 'POST').flush({ message: 'x', code: status === 503 ? 'KNOWLEDGE_UNAVAILABLE' : undefined }, { status, statusText: 'err' });
      await settle();
      expect(root.querySelector('aside [role=alert]')?.textContent).toContain(texto);
    }
  });

  it('el coach elimina un recurso solo tras confirmar', async () => {
    const { root, settle } = await abrir('COACH');
    buscar().flush([]);
    http.expectOne((r) => r.url === '/api/knowledge/documents' && r.method === 'GET').flush([DOC]);
    await settle();
    boton(root, 'Eliminar').click();
    await settle();
    expect(root.querySelector('[role=alertdialog]')).not.toBeNull();
    http.expectNone((r) => r.method === 'DELETE');
    const confirmar = [...root.querySelectorAll('[role=alertdialog] button')].find((b) => b.textContent?.trim() === 'Eliminar') as HTMLButtonElement;
    confirmar.click();
    http.expectOne((r) => r.url === '/api/knowledge/documents/5' && r.method === 'DELETE').flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(root.querySelector('[role=alertdialog]')).toBeNull();
    expect(root.textContent).toContain('Todavía no subiste recursos');
  });

  it('muestra el 403 al eliminar un recurso ajeno', async () => {
    const { root, settle } = await abrir('COACH');
    buscar().flush([]);
    http.expectOne((r) => r.url === '/api/knowledge/documents' && r.method === 'GET').flush([DOC]);
    await settle();
    boton(root, 'Eliminar').click();
    await settle();
    ([...root.querySelectorAll('[role=alertdialog] button')].find((b) => b.textContent?.trim() === 'Eliminar') as HTMLButtonElement).click();
    http.expectOne((r) => r.method === 'DELETE').flush({ message: 'x' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(root.querySelector('[role=alertdialog]')?.textContent).toContain('Solo el coach que subió');
  });
});
