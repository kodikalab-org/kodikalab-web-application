import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { API_URL } from './api';
import { Session } from './session';
import { GroupVisibility, MembershipStatus, StudyGroupDetail } from './teams-api';

/** Llamadas de la página del grupo (`/grupos/:id`); viven aparte para no engordar el bundle inicial. */

/** `GET /teams/{id}/members`: integrante activo con su posición en el ranking del grupo. */
export interface GroupMember {
  membershipId: number;
  userId: number;
  fullName: string;
  codeforcesHandle: string | null;
  acceptedProblems: number;
  position: number;
  joinedAt: string | null;
}

/** Cuerpo de `PATCH /teams/{id}` (grupo publicado). */
export interface UpdateGroupRequest {
  name: string;
  description: string | null;
  expectedLevel: string | null;
  sessionSchedule: string | null;
  maxCapacity: number | null;
  visibility: Exclude<GroupVisibility, 'ARCHIVADO'>;
}

export interface LeaveGroupResponse {
  message: string;
  membershipId: number;
  groupId: number;
  status: MembershipStatus;
  leftAt: string;
}

const MIEMBROS_DEMO: GroupMember[] = [
  { membershipId: 1, userId: 1, fullName: 'Valeria Núñez', codeforcesHandle: 'valeria_n', acceptedProblems: 12, position: 1, joinedAt: null },
  { membershipId: 2, userId: 2, fullName: 'Diego Paredes', codeforcesHandle: null, acceptedProblems: 9, position: 2, joinedAt: null },
  { membershipId: 3, userId: 3, fullName: 'Camila Rojas', codeforcesHandle: 'camirojas', acceptedProblems: 9, position: 2, joinedAt: null },
];

@Injectable({ providedIn: 'root' })
export class GroupHubApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);
  private readonly session = inject(Session);

  /** Integrantes activos con su posición en el ranking (coach dueño o integrante activo). */
  members(groupId: number) {
    if (this.session.demo()) return of(MIEMBROS_DEMO.map((member) => ({ ...member })));
    return this.http.get<GroupMember[]>(`${this.url}/teams/${groupId}/members`, { timeout: 15000 });
  }

  /** El practicante sale del grupo (queda RETIRADO). */
  leave(groupId: number) {
    if (this.session.demo()) return this.demoWriteBlocked();
    return this.http.post<LeaveGroupResponse>(`${this.url}/teams/${groupId}/leave`, {}, { timeout: 15000 });
  }

  /** El coach dueño archiva el grupo publicado. */
  archive(groupId: number) {
    if (this.session.demo()) return this.demoWriteBlocked();
    return this.http.post<StudyGroupDetail>(`${this.url}/teams/${groupId}/archive`, {}, { timeout: 15000 });
  }

  /** El coach dueño edita un grupo publicado. */
  update(groupId: number, body: UpdateGroupRequest) {
    if (this.session.demo()) return this.demoWriteBlocked();
    return this.http.patch<StudyGroupDetail>(`${this.url}/teams/${groupId}`, body, { timeout: 15000 });
  }

  private demoWriteBlocked() {
    return throwError(() => new HttpErrorResponse({ status: 400, error: {
      message: 'Demostración: los cambios no se guardan. Inicia sesión para gestionar grupos y solicitudes.',
    } }));
  }
}
