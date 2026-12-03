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
const DOC = { documentId: 5, type: 'RECURSO', title: 'Handbook de grafos', source: 'handbook.pdf', topics: ['Grafos'], difficulty: 'INTERMEDIO', chunks: 40, uploadedBy: { id: 1, fullName: 'Coach Uno' }, createdAt: null, ownedByMe: true };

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

  it('sin consulta, un resultado sin fragmento ni página no muestra bloque vacío ni "p. null"', async () => {
    const { root, settle } = await abrir('PRACTICANTE');
    buscar().flush([{ ...HIT, snippet: '', page: null, score: 0 }]);
    await settle();
    expect(root.querySelectorAll('li.kl-row')).toHaveLength(1);
    expect(root.querySelectorAll('li.kl-row p.leading-5')).toHaveLength(0);
    expect(root.textContent).not.toContain('p. null');
    expect(root.textContent).not.toContain('null');
  });

  it('informa que la búsqueda no pudo completarse y permite reintentar', async () => {
    const { root, settle } = await abrir('PRACTICANTE');
    buscar().flush({ message: 'x', code: 'KNOWLEDGE_UNAVAILABLE' }, { status: 503, statusText: 'Service Unavailable' });
    await settle();
    const alerta = root.querySelector('[role=alert]')!;
    expect(alerta.querySelector('strong')?.textContent?.trim()).toBe('No pudimos completar la búsqueda');
    expect(alerta.querySelector('p')?.textContent?.trim()).toBe('El catálogo de recursos no está disponible por ahora.');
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
    for (const [status, texto] of [[413, '20 MB'], [503, 'No se pudo procesar el documento']] as const) {
      root.querySelector('aside form')!.dispatchEvent(new Event('submit'));
      const message = status === 503 ? 'No se pudo procesar el documento en este momento. Inténtalo más tarde.' : 'x';
      http.expectOne((r) => r.method === 'POST').flush({ message, code: status === 503 ? 'KNOWLEDGE_UNAVAILABLE' : undefined }, { status, statusText: 'err' });
      await settle();
      expect(root.querySelector('aside [role=alert]')?.textContent).toContain(texto);
      expect(root.querySelector('aside [role=alert]')?.textContent).not.toContain('búsqueda');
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

  it('oculta Eliminar en los recursos que el coach no subió', async () => {
    const { root, settle } = await abrir('COACH');
    buscar().flush([]);
    http.expectOne((r) => r.url === '/api/knowledge/documents' && r.method === 'GET').flush([{ ...DOC, ownedByMe: false }, { ...DOC, documentId: 6, title: 'Mi guía', ownedByMe: true }]);
    await settle();
    expect(root.querySelectorAll('aside ul > li')).toHaveLength(2);
    expect(root.querySelector('aside ul')?.textContent).toContain('Handbook de grafos');
    expect(root.querySelectorAll('aside ul button[aria-label^="Eliminar"]')).toHaveLength(1);
    expect(root.querySelector<HTMLButtonElement>('button[aria-label="Eliminar Mi guía"]')).not.toBeNull();
    expect(root.querySelector<HTMLButtonElement>('button[aria-label="Eliminar Handbook de grafos"]')).toBeNull();
  });

  it('informa que el PDF ya fue cargado ante un 409', async () => {
    const { root, settle } = await abrir('COACH');
    buscar().flush([]);
    http.expectOne((r) => r.url === '/api/knowledge/documents' && r.method === 'GET').flush([]);
    await settle();
    const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['%PDF-1.4'], 'a.pdf', { type: 'application/pdf' })] });
    input.dispatchEvent(new Event('change'));
    const titulo = root.querySelector<HTMLInputElement>('input[name=titulo]')!;
    titulo.value = 'Duplicado'; titulo.dispatchEvent(new Event('input'));
    boton(root, 'Grafos').click();
    await settle();
    root.querySelector('aside form')!.dispatchEvent(new Event('submit'));
    http.expectOne((r) => r.method === 'POST').flush({ message: 'duplicado' }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(root.querySelector('aside [role=alert]')?.textContent).toContain('Este PDF ya fue cargado.');
  });
});
