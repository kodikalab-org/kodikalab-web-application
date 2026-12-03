import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_URL } from './api';
import { KnowledgeApi, etiquetaDificultad, knowledgeError } from './knowledge-api';
import { Session } from './session';

describe('KnowledgeApi', () => {
  let http: HttpTestingController;
  let api: KnowledgeApi;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_URL, useValue: '/api' }] });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(KnowledgeApi);
  });
  afterEach(() => { http.verify(); TestBed.inject(Session).logout(); });

  it('omite los filtros vacíos y normaliza temas ausentes', () => {
    let hits: unknown;
    api.search({ query: ' ', topic: 'Grafos', difficulty: '' }).subscribe((h) => (hits = h));
    const req = http.expectOne((r) => r.url === '/api/knowledge/resources');
    expect(req.request.params.keys()).toEqual(['topic']);
    req.flush([{ documentId: 1, title: 'A', topics: null }]);
    expect(hits).toEqual([expect.objectContaining({ title: 'A', topics: [] })]);
  });

  it('pide los documentos del tipo RECURSO', () => {
    api.documents().subscribe();
    http.expectOne((r) => r.url === '/api/knowledge/documents' && r.params.get('type') === 'RECURSO').flush([]);
  });

  it('en demostración no llama al backend y bloquea los cambios', () => {
    TestBed.inject(Session).startDemo('COACH');
    let busqueda: unknown[] = [];
    api.search({ topic: 'grafos' }).subscribe((h) => (busqueda = h));
    expect(busqueda.length).toBeGreaterThan(0);
    let error: unknown;
    api.remove(1).subscribe({ error: (e) => (error = e) });
    expect(knowledgeError(error).message).toContain('Demostración');
  });

  it('traduce los errores a mensajes en español', () => {
    expect(knowledgeError(new HttpErrorResponse({ status: 503 })).unavailable).toBe(true);
    expect(knowledgeError(new HttpErrorResponse({ status: 413 })).message).toContain('20 MB');
    expect(knowledgeError(new HttpErrorResponse({ status: 400, error: { message: 'El PDF está vacío' } })).message).toBe('El PDF está vacío');
    expect(etiquetaDificultad('AVANZADO')).toBe('Avanzado');
    expect(etiquetaDificultad(null)).toBe('Sin dificultad');
  });
});
