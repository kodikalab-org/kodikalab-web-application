import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { map } from 'rxjs';
import { API_URL } from './api';
import { TeamCompetition } from './team-api';

export type CompetitionStatus = 'PROGRAMADA' | 'EN_CURSO' | 'FINALIZADA';
export type PenaltyRule = 'ICPC_20_MIN' | 'IOI_POINTS';
export type CompetitionAccessType = 'PUBLICO_GRUPO' | 'PRIVADO_PASS';

/** `POST /competitions`: `CreateCompetitionRequest`. Dates are ISO-8601 with an offset. */
export interface CreateCompetitionRequest {
  teamId: number;
  eventName: string;
  description: string | null;
  accessType: CompetitionAccessType;
  /** Required for `PRIVADO_PASS`, rejected for `PUBLICO_GRUPO`. */
  accessKey: string | null;
  penaltyRule: PenaltyRule;
  /** Null lets the backend pick its default. */
  scoreboardFreezeMinutes: number | null;
  startsAt: string;
  endsAt: string;
}

/** `CompetitionResponse`: never includes the access key. */
export interface CompetitionResponse {
  id: number;
  teamId: number;
  eventName: string;
  description: string | null;
  accessType: CompetitionAccessType;
  penaltyRule: PenaltyRule;
  durationMinutes: number;
  scoreboardFreezeMinutes: number;
  status: CompetitionStatus;
  startsAt: string;
  endsAt: string;
}

/** A contest of a team's list, with the private-key state the viewer has for it. */
export interface ContestListItem extends TeamCompetition {
  /** The contest is private: a practitioner needs its key before seeing problems and standings. */
  requiresKey: boolean;
  /** The viewer already unlocked it (always true for public contests and the coach). */
  hasAccess: boolean;
}

export type ScoreboardResult = 'RESUELTO' | 'PENDIENTE' | 'EN_PROGRESO' | 'SIN_INTENTOS' | 'FROZEN';

export interface ScoreboardProblem {
  competitionProblemId: number;
  letter: string;
  title: string;
  score: number | null;
  /** Color of the problem's balloon, chosen by the backend. */
  balloonColor: string;
}

export interface ScoreboardCell {
  competitionProblemId?: number;
  letter?: string;
  result: ScoreboardResult;
  /** Submissions registered for the problem (the accepted one included). */
  attempts: number;
  /** Minutes from the contest start to the accepted submission; null when not accepted or hidden. */
  minutes: number | null;
  firstSolve: boolean;
}

export interface ScoreboardRow {
  /** Tied participants share a position. */
  position: number;
  userId: number;
  fullName: string;
  solved: number;
  score: number;
  penaltyMinutes: number;
  cells: ScoreboardCell[];
}

/** `GET /competitions/{id}/standings`: the ICPC-style scoreboard. */
export interface Scoreboard {
  competitionId: number;
  teamId: number;
  eventName: string;
  status: CompetitionStatus;
  penaltyRule: PenaltyRule | string;
  startsAt: string | null;
  endsAt: string | null;
  /** The freeze window is open: other participants' results are hidden from non-privileged viewers. */
  frozen?: boolean;
  freezeStartsAt?: string | null;
  /** The viewer sees live data even though the scoreboard is frozen (coach). */
  liveView?: boolean;
  problems: ScoreboardProblem[];
  rows: ScoreboardRow[];
}

/** Stable `code` of an error body (`CONTEST_KEY_REQUIRED`, `CONTEST_KEY_INVALID`), or null. */
export function errorCode(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const code = (error.error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : null;
}

/** The lifecycle only advances one step: PROGRAMADA, EN_CURSO, FINALIZADA (mirrors `CompetitionStatus.canAdvanceTo`). */
export function nextStatus(status: CompetitionStatus): CompetitionStatus | null {
  if (status === 'PROGRAMADA') return 'EN_CURSO';
  if (status === 'EN_CURSO') return 'FINALIZADA';
  return null;
}

/**
 * Splits a team's contests into "current and upcoming" (running first, then scheduled by start,
 * soonest first) and "past" (finished, newest first).
 */
export function splitCompetitions<T extends { status: CompetitionStatus; startsAt: string }>(
  items: readonly T[],
): { current: T[]; past: T[] } {
  const time = (item: T) => Date.parse(item.startsAt);
  const current = items
    .filter((item) => item.status !== 'FINALIZADA')
    .sort(
      (a, b) =>
        Number(b.status === 'EN_CURSO') - Number(a.status === 'EN_CURSO') || time(a) - time(b),
    );
  const past = items
    .filter((item) => item.status === 'FINALIZADA')
    .sort((a, b) => time(b) - time(a));
  return { current, past };
}

/** Coach contest management. Listing a team's contests lives in `TeamApi.competitions`. */
@Injectable({ providedIn: 'root' })
export class CompetitionsApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);

  create(body: CreateCompetitionRequest) {
    return this.http.post<CompetitionResponse>(`${this.url}/competitions`, body, {
      timeout: 15000,
    });
  }

  changeStatus(competitionId: number, status: CompetitionStatus) {
    return this.http.patch<CompetitionResponse>(
      `${this.url}/competitions/${competitionId}/status`,
      { status },
      { timeout: 15000 },
    );
  }

  /** Contests of one team with the private-key state (`requiresKey` / `hasAccess`). */
  listByTeam(teamId: number) {
    return this.http
      .get<{
        teamId: number;
        items: {
          id: number;
          eventName: string;
          status: CompetitionStatus;
          startsAt: string;
          endsAt: string;
          problemsCount: number;
          requiresKey?: boolean;
          hasAccess?: boolean;
        }[];
      }>(`${this.url}/competitions`, { params: new HttpParams().set('teamId', teamId), timeout: 15000 })
      .pipe(
        map(({ teamId: team, items }) =>
          items.map(
            (item): ContestListItem => ({
              competitionId: item.id,
              teamId: team,
              eventName: item.eventName,
              status: item.status,
              startsAt: item.startsAt,
              endsAt: item.endsAt,
              problemsCount: item.problemsCount,
              requiresKey: item.requiresKey === true,
              hasAccess: item.hasAccess !== false,
            }),
          ),
        ),
      );
  }

  standings(competitionId: number) {
    return this.http.get<Scoreboard>(`${this.url}/competitions/${competitionId}/standings`, {
      timeout: 15000,
    });
  }

  /** Unlocks a private contest for the viewer: 403 `CONTEST_KEY_INVALID` when the key is wrong. */
  unlock(competitionId: number, accessKey: string) {
    return this.http.post<{ competitionId: number; hasAccess: boolean }>(
      `${this.url}/competitions/${competitionId}/access`,
      { accessKey },
      { timeout: 15000 },
    );
  }
}
