import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, concatMap, from, map, of, throwError, toArray } from 'rxjs';
import { API_URL, apiError, fieldErrors } from './api';
import { Session } from './session';

/** Bibliografía adicional de los problemas asignados (US-20). */

export interface BibliographyDraft {
  title: string;
  url: string;
  /** Recurso de la biblioteca del que sale, o `null` si se escribió a mano. */
  documentId: string | null;
}

export interface BibliographyEntry extends BibliographyDraft {
  id: number;
  competitionProblemId: number;
  createdAt: string;
}

export interface LibraryMatch {
  documentId: string;
  title: string;
  source: string | null;
  topics: string[];
  difficulty: string | null;
}

export interface LibrarySuggestion extends LibraryMatch {
  relatedTopic: string | null;
  reason: string;
}

export interface LibrarySearch {
  query: string;
  status: 'OK' | 'RELATED' | 'NOT_FOUND';
  direct: LibraryMatch[];
  related: LibrarySuggestion[];
  message: string | null;
}

export interface AssignmentBibliography {
  competitionProblemId: number;
  entries: BibliographyEntry[];
  canEdit: boolean;
}

export interface CompetitionBibliography {
  competitionId: number;
  items: { competitionProblemId: number; entries: BibliographyEntry[] }[];
}

/** Texto de un fallo: primero los mensajes de los campos y, si no hay, el general. */
export function bibliographyError(error: unknown): string {
  const fields = Object.values(fieldErrors(error));
  return fields.length ? fields.join('. ') : apiError(error);
}

@Injectable({ providedIn: 'root' })
export class BibliographyApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);
  private readonly session = inject(Session);

  /** `GET /problems/bibliography/search` (coach). */
  search(query: string, problemId: number | null): Observable<LibrarySearch> {
    if (this.session.demo()) {
      return of({ query, status: 'NOT_FOUND', direct: [], related: [], message: 'Demostración: no hay biblioteca conectada.' });
    }
    let params = new HttpParams().set('q', query);
    if (problemId !== null) params = params.set('problemId', problemId);
    return this.http.get<LibrarySearch>(`${this.url}/problems/bibliography/search`, { params, timeout: 20000 });
  }

  forAssignment(competitionProblemId: number): Observable<AssignmentBibliography> {
    if (this.session.demo()) return of({ competitionProblemId, entries: [], canEdit: false });
    return this.http.get<AssignmentBibliography>(this.assignmentUrl(competitionProblemId), { timeout: 15000 });
  }

  forCompetition(competitionId: number): Observable<CompetitionBibliography> {
    if (this.session.demo()) return of({ competitionId, items: [] });
    return this.http.get<CompetitionBibliography>(`${this.url}/competitions/${competitionId}/bibliography`, { timeout: 15000 });
  }

  add(competitionProblemId: number, draft: BibliographyDraft): Observable<BibliographyEntry> {
    if (this.session.demo()) return throwError(() => new Error('demo'));
    return this.http.post<BibliographyEntry>(this.assignmentUrl(competitionProblemId), draft, { timeout: 15000 });
  }

  remove(competitionProblemId: number, entryId: number): Observable<void> {
    if (this.session.demo()) return throwError(() => new Error('demo'));
    return this.http.delete<void>(`${this.assignmentUrl(competitionProblemId)}/${entryId}`, { timeout: 15000 });
  }

  /**
   * Guarda, de uno en uno, los borradores de los problemas recién asignados. Nunca falla: devuelve un texto por cada
   * enlace que no se pudo guardar.
   */
  saveDrafts(
    assigned: { competitionProblemId: number; problemId: number }[],
    drafts: Record<number, BibliographyDraft[]>,
  ): Observable<string[]> {
    const pending = assigned.flatMap((item) =>
      (drafts[item.problemId] ?? []).map((draft) => ({ id: item.competitionProblemId, draft })),
    );
    if (!pending.length) return of([]);
    return from(pending).pipe(
      concatMap(({ id, draft }) =>
        this.add(id, draft).pipe(
          map(() => null),
          catchError((error: unknown) => of(`«${draft.title}» (${draft.url}): ${bibliographyError(error)}`)),
        ),
      ),
      toArray(),
      map((results) => results.filter((result): result is string => result !== null)),
    );
  }

  private assignmentUrl(competitionProblemId: number): string {
    return `${this.url}/problems/assigned/${competitionProblemId}/bibliography`;
  }
}
