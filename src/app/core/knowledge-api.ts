import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { API_URL, apiError, apiErrorCode } from './api';
import { Session } from './session';

/** Recursos académicos y documentos del catálogo (RAG). Toda la capa HTTP de la función vive aquí. */

export interface ResourceHit {
  documentId: number | string;
  title: string;
  source: string | null;
  topics: string[];
  difficulty: string | null;
  page: number | null;
  snippet: string | null;
  score?: number | null;
}

export interface RelatedResourceHit extends ResourceHit {
  relatedTopic: string | null;
  reason: string | null;
}

export type ProblemResourcesStatus = 'OK' | 'NO_DIRECT_MATCH' | 'UNAVAILABLE';

export interface ProblemResources {
  problem: { title: string; topics: string[]; difficulty: string | null } | null;
  direct: ResourceHit[];
  related: RelatedResourceHit[];
  status: ProblemResourcesStatus;
  message?: string | null;
}

export interface KnowledgeDocument {
  documentId: number | string;
  type: string;
  title: string;
  source: string | null;
  topics: string[];
  difficulty: string | null;
  chunks: number | null;
  uploadedBy: { id: number; fullName: string } | null;
  createdAt: string | null;
  ownedByMe: boolean;
}

export interface ResourceQuery {
  query?: string;
  topic?: string;
  difficulty?: string;
  limit?: number;
}

export interface UploadRequest {
  file: File;
  title: string;
  topics: string[];
  difficulty: string;
}

export const DIFICULTADES: readonly { valor: string; etiqueta: string }[] = [
  { valor: 'PRINCIPIANTE', etiqueta: 'Principiante' },
  { valor: 'INTERMEDIO', etiqueta: 'Intermedio' },
  { valor: 'AVANZADO', etiqueta: 'Avanzado' },
];

export function etiquetaDificultad(valor: string | null | undefined): string {
  if (!valor) return 'Sin dificultad';
  return DIFICULTADES.find((d) => d.valor === valor.toUpperCase())?.etiqueta ?? valor;
}

const CATALOGO_CAIDO = 'El catálogo de recursos no está disponible por ahora.';
const SUBIDA_CAIDA = 'No se pudo procesar el documento en este momento. Inténtalo más tarde.';

/**
 * Texto en español para un fallo de la API de conocimiento; `retryable` indica si repetir puede funcionar.
 * El texto es el cuerpo del aviso: no repite el título que ponga la pantalla. En un 503, al subir manda el
 * mensaje del backend; al consultar no, porque su texto repite «la búsqueda no pudo completarse».
 */
export function knowledgeError(error: unknown, contexto: 'consulta' | 'subida' = 'consulta'): { message: string; retryable: boolean; unavailable: boolean } {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 503 || apiErrorCode(error) === 'KNOWLEDGE_UNAVAILABLE') {
      const backend: unknown = error.error?.message;
      const subida = typeof backend === 'string' && backend.trim() !== '' ? backend : SUBIDA_CAIDA;
      return { message: contexto === 'subida' ? subida : CATALOGO_CAIDO, retryable: true, unavailable: true };
    }
    if (error.status === 409) return { message: 'Este PDF ya fue cargado.', retryable: false, unavailable: false };
    if (error.status === 413) return { message: 'El archivo supera el tamaño máximo de 20 MB.', retryable: false, unavailable: false };
    if (error.status === 403) return { message: 'Solo el coach que subió el recurso puede gestionarlo.', retryable: false, unavailable: false };
    if (error.status === 400) {
      const body = error.error;
      const message = typeof body?.message === 'string' && body.message.trim() !== '' ? body.message : 'Revisa el archivo y los datos del recurso.';
      return { message, retryable: false, unavailable: false };
    }
  }
  return { message: apiError(error), retryable: true, unavailable: false };
}

const DEMO_RECURSOS: ResourceHit[] = [
  { documentId: 'demo-1', title: 'Competitive Programmer’s Handbook', source: 'Antti Laaksonen · Libro', topics: ['Grafos', 'Caminos mínimos'], difficulty: 'INTERMEDIO', page: 85, snippet: 'BFS recorre el grafo por niveles y calcula distancias mínimas en grafos sin pesos.' },
  { documentId: 'demo-2', title: 'Competitive Programming 4', source: 'Steven y Felix Halim · Libro', topics: ['Grafos'], difficulty: 'INTERMEDIO', page: 142, snippet: 'Estrategias para modelar problemas de rutas como grafos.' },
  { documentId: 'demo-3', title: 'Introducción a la programación dinámica', source: 'Material del club', topics: ['Programación dinámica'], difficulty: 'PRINCIPIANTE', page: 3, snippet: 'Subproblemas, estados y transiciones con ejemplos resueltos.' },
];
const DEMO_DOCUMENTOS: KnowledgeDocument[] = DEMO_RECURSOS.map((r, i) => ({
  documentId: r.documentId, type: 'RECURSO', title: r.title, source: r.source, topics: r.topics, difficulty: r.difficulty,
  chunks: 20 + i, uploadedBy: { id: 1, fullName: 'Coach de demostración' }, createdAt: null, ownedByMe: true,
}));

function normalizarHit<T extends ResourceHit>(hit: T): T {
  return { ...hit, topics: hit.topics ?? [] };
}

@Injectable({ providedIn: 'root' })
export class KnowledgeApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);
  private readonly session = inject(Session);

  /** `GET /knowledge/resources`: búsqueda en el catálogo (todos los roles). */
  search(filters: ResourceQuery): Observable<ResourceHit[]> {
    if (this.session.demo()) return of(this.demoSearch(filters));
    let params = new HttpParams();
    if (filters.query?.trim()) params = params.set('query', filters.query.trim());
    if (filters.topic?.trim()) params = params.set('topic', filters.topic.trim());
    if (filters.difficulty) params = params.set('difficulty', filters.difficulty);
    if (filters.limit) params = params.set('limit', filters.limit);
    return new Observable((subscriber) =>
      this.http.get<ResourceHit[]>(`${this.url}/knowledge/resources`, { params, timeout: 20000 }).subscribe({
        next: (hits) => { subscriber.next((hits ?? []).map(normalizarHit)); subscriber.complete(); },
        error: (error: unknown) => subscriber.error(error),
      }),
    );
  }

  /** `GET /knowledge/resources/for-problem/{id}`: recursos directos y de temas relacionados. */
  forProblem(competitionProblemId: number, teamId: number | null): Observable<ProblemResources> {
    if (this.session.demo()) {
      return of({
        problem: { title: 'Camino mínimo en grilla', topics: ['Grafos', 'Caminos mínimos'], difficulty: 'INTERMEDIO' },
        direct: DEMO_RECURSOS.slice(0, 2),
        related: [],
        status: 'OK' as const,
      });
    }
    let params = new HttpParams();
    if (teamId !== null) params = params.set('teamId', teamId);
    return new Observable((subscriber) =>
      this.http.get<ProblemResources>(`${this.url}/knowledge/resources/for-problem/${competitionProblemId}`, { params, timeout: 20000 }).subscribe({
        next: (body) => {
          subscriber.next({
            problem: body.problem ? { ...body.problem, topics: body.problem.topics ?? [] } : null,
            direct: (body.direct ?? []).map(normalizarHit),
            related: (body.related ?? []).map(normalizarHit),
            status: body.status,
            message: body.message ?? null,
          });
          subscriber.complete();
        },
        error: (error: unknown) => subscriber.error(error),
      }),
    );
  }

  /** `GET /knowledge/documents?type=RECURSO` (coach). */
  documents(): Observable<KnowledgeDocument[]> {
    if (this.session.demo()) return of(DEMO_DOCUMENTOS.map((d) => ({ ...d })));
    return new Observable((subscriber) =>
      this.http.get<KnowledgeDocument[]>(`${this.url}/knowledge/documents`, { params: { type: 'RECURSO' }, timeout: 20000 }).subscribe({
        next: (docs) => { subscriber.next((docs ?? []).map((d) => ({ ...d, topics: d.topics ?? [] }))); subscriber.complete(); },
        error: (error: unknown) => subscriber.error(error),
      }),
    );
  }

  /** `POST /knowledge/documents` multipart: PDF, título, temas y dificultad (coach). */
  upload(request: UploadRequest): Observable<KnowledgeDocument> {
    if (this.session.demo()) return this.demoBlocked();
    const form = new FormData();
    form.append('file', request.file, request.file.name);
    form.append('title', request.title);
    form.append('difficulty', request.difficulty);
    for (const topic of request.topics) form.append('topics', topic);
    return this.http.post<KnowledgeDocument>(`${this.url}/knowledge/documents`, form, { timeout: 120000 });
  }

  /** `DELETE /knowledge/documents/{id}` (coach que lo subió). */
  remove(documentId: number | string): Observable<void> {
    if (this.session.demo()) return this.demoBlocked();
    return this.http.delete<void>(`${this.url}/knowledge/documents/${documentId}`, { timeout: 20000 });
  }

  private demoSearch(filters: ResourceQuery): ResourceHit[] {
    const texto = (filters.query ?? '').trim().toLowerCase();
    const tema = (filters.topic ?? '').trim().toLowerCase();
    return DEMO_RECURSOS.filter(
      (r) =>
        (!texto || `${r.title} ${r.snippet}`.toLowerCase().includes(texto)) &&
        (!tema || r.topics.some((t) => t.toLowerCase().includes(tema))) &&
        (!filters.difficulty || r.difficulty === filters.difficulty),
    ).map((r) => ({ ...r, topics: [...r.topics] }));
  }

  private demoBlocked(): Observable<never> {
    return throwError(() => new HttpErrorResponse({ status: 400, error: { message: 'Demostración: los cambios no se guardan. Inicia sesión para gestionar recursos.' } }));
  }
}
