import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_URL } from '../../core/api';
import { BibliographyDraft } from '../../core/bibliography-api';
import { BibliografiaAsignada } from './bibliografia-asignada';
import { isWebLink } from './bibliografia-modelo';
import { BibliografiaSelector } from './bibliografia-selector';

const providers = [provideHttpClient(), provideHttpClientTesting(), { provide: API_URL, useValue: '/api' }];

const type = (root: HTMLElement, selector: string, value: string) => {
  const input = root.querySelector<HTMLInputElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
};
const button = (root: HTMLElement, text: string) =>
  Array.from(root.querySelectorAll('button')).find((b) => b.textContent?.trim() === text)!;

describe('isWebLink', () => {
  it('accepts only absolute http and https links without credentials or spaces', () => {
    expect(isWebLink('https://libros.example/a.pdf')).toBe(true);
    expect(isWebLink('http://libros.example')).toBe(true);
    for (const value of [
      '', 'javascript:alert(1)', 'data:text/html,x', 'ftp://libros.example', 'www.libros.example', 'https:///x',
      'https://a:b@libros.example', 'https://libros.example/con espacio', 'https://libros.example/' + 'a'.repeat(500),
    ]) {
      expect(isWebLink(value), value).toBe(false);
    }
  });
});

describe('BibliografiaSelector', () => {
  let http: HttpTestingController;

  async function setup() {
    TestBed.configureTestingModule({ providers });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BibliografiaSelector);
    fixture.componentRef.setInput('problemId', 9);
    const added: BibliographyDraft[] = [];
    fixture.componentInstance.add.subscribe((draft) => added.push(draft));
    const root = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
    };
    await settle();
    const search = async (query: string) => {
      type(root, 'input[type="search"]', query);
      button(root, 'Buscar').click();
      await settle();
      return http.expectOne((r) => r.url === '/api/problems/bibliography/search');
    };
    return { root, settle, search, added };
  }

  afterEach(() => http.verify());

  it('selecting a library book asks for the e-book link and then adds that link', async () => {
    const { root, settle, search, added } = await setup();
    const request = await search('grafos');
    expect(request.request.params.get('q')).toBe('grafos');
    expect(request.request.params.get('problemId')).toBe('9');
    request.flush({ query: 'grafos', status: 'OK', direct: [{ documentId: 'abc', title: 'Manual de grafos', source: 'g.pdf', topics: ['Grafos'], difficulty: null }], related: [], message: null });
    await settle();
    root.querySelector<HTMLButtonElement>('button[aria-label="Seleccionar Manual de grafos"]')!.click();
    await settle();
    expect(root.textContent).toContain('pega el enlace al libro electrónico');
    button(root, 'Agregar enlace').click();
    await settle();
    expect(added).toEqual([]);
    expect(root.textContent).toContain('Ingresa un enlace http:// o https:// válido');
    type(root, 'input[type="url"]', 'https://libros.example/grafos');
    button(root, 'Agregar enlace').click();
    expect(added).toEqual([{ title: 'Manual de grafos', url: 'https://libros.example/grafos', documentId: 'abc' }]);
  });

  it('shows no unrelated results for a name that does not exist and lets the coach try again', async () => {
    const { root, settle, search } = await setup();
    (await search('zzyzx')).flush({ query: 'zzyzx', status: 'NOT_FOUND', direct: [], related: [], message: 'La búsqueda no pudo completarse: no hay recursos para «zzyzx».' });
    await settle();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('La búsqueda no pudo completarse');
    expect(root.querySelector('ul')).toBeNull();
    button(root, 'Volver a intentar').click();
    await settle();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(root.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe('');
  });

  it('reports a failed search and repeats it on demand', async () => {
    const { root, settle, search } = await setup();
    (await search('grafos')).flush({ message: 'La biblioteca no está disponible' }, { status: 503, statusText: 'Unavailable' });
    await settle();
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('La búsqueda no pudo completarse');
    button(root, 'Reintentar').click();
    http.expectOne((r) => r.url === '/api/problems/bibliography/search').flush({ query: 'grafos', status: 'NOT_FOUND', direct: [], related: [], message: 'x' });
  });

  it('separates related suggestions from direct matches and explains why they are proposed', async () => {
    const { root, settle, search } = await setup();
    (await search('constructivos')).flush({ query: 'constructivos', status: 'RELATED', direct: [], related: [{ documentId: 'v', title: 'Voraces', source: null, topics: [], difficulty: null, relatedTopic: 'Algoritmos voraces', reason: 'Tema cercano al reto «Mochila».' }], message: 'No hay coincidencias directas para «constructivos».' });
    await settle();
    expect(root.querySelector('ul[aria-label="Coincidencias directas"]')).toBeNull();
    const related = root.querySelector('ul[aria-label="Sugerencias relacionadas"]')!;
    expect(related.textContent).toContain('Tema cercano al reto «Mochila».');
    expect(root.textContent).toContain('No hay coincidencias directas');
  });
});

describe('BibliografiaAsignada', () => {
  let http: HttpTestingController;
  const entry = { id: 3, competitionProblemId: 51, title: 'Libro', url: 'https://libros.example/a', documentId: null, createdAt: '2026-12-01T00:00:00Z' };

  async function setup(canEdit: boolean) {
    TestBed.configureTestingModule({ providers });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(BibliografiaAsignada);
    fixture.componentRef.setInput('competitionProblemId', 51);
    const root = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
    };
    await settle();
    http.expectOne('/api/problems/assigned/51/bibliography').flush({ competitionProblemId: 51, entries: [entry], canEdit });
    await settle();
    return { root, settle };
  }

  afterEach(() => http.verify());

  it('shows safe external links and no editing controls to readers', async () => {
    const { root } = await setup(false);
    const link = root.querySelector<HTMLAnchorElement>('a')!;
    expect(link.getAttribute('href')).toBe('https://libros.example/a');
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(root.querySelector('button')).toBeNull();
  });

  it('lets the owning coach add and remove links', async () => {
    const { root, settle } = await setup(true);
    button(root, 'Agregar bibliografía adicional').click();
    await settle();
    type(root, 'app-bibliografia-selector input[type="text"]', 'Otro libro');
    type(root, 'input[type="url"]', 'https://libros.example/b');
    button(root, 'Agregar enlace').click();
    const post = http.expectOne('/api/problems/assigned/51/bibliography');
    expect(post.request.body).toEqual({ title: 'Otro libro', url: 'https://libros.example/b', documentId: null });
    post.flush({ ...entry, id: 4, title: 'Otro libro', url: 'https://libros.example/b' });
    await settle();
    expect(root.querySelectorAll('li').length).toBe(2);
    root.querySelector<HTMLButtonElement>('button[aria-label="Quitar Libro"]')!.click();
    const remove = http.expectOne('/api/problems/assigned/51/bibliography/3');
    expect(remove.request.method).toBe('DELETE');
    remove.flush(null);
    await settle();
    expect(root.querySelectorAll('li').length).toBe(1);
  });
});
