import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { API_URL, apiError } from './api';
import { Session } from './session';

/** US-17: resumen del desempeño del equipo (`GET /analytics/teams/{teamId}/summary`, coach dueño). */

export type SummaryStatus = 'OK' | 'LIMITED_ACTIVITY' | 'NO_DATA';

/** Observación con su evidencia; el backend puede enviar texto suelto u objetos. */
export interface SummaryItem {
  title: string;
  detail: string | null;
  evidence: string | null;
}

export interface TeamSummary {
  status: SummaryStatus;
  period: string | null;
  confirmed: SummaryItem[];
  needsEvidence: SummaryItem[];
  strengths: SummaryItem[];
  toReinforce: SummaryItem[];
  unavailable: string[];
  metrics: { label: string; value: string }[];
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'string') return valor;
  if (typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
  return null;
}

function item(valor: unknown): SummaryItem {
  if (typeof valor === 'string') return { title: valor, detail: null, evidence: null };
  const o = (valor ?? {}) as Record<string, unknown>;
  const title = texto(o['title'] ?? o['topic'] ?? o['topicName'] ?? o['label'] ?? o['name'] ?? o['text'] ?? o['message']) ?? 'Observación';
  const evidencia = o['evidence'];
  return {
    title,
    detail: texto(o['detail'] ?? o['description'] ?? o['reason']),
    evidence: Array.isArray(evidencia) ? evidencia.map((e) => texto(e) ?? '').filter(Boolean).join(' · ') || null : texto(evidencia),
  };
}

function items(valor: unknown): SummaryItem[] {
  return Array.isArray(valor) ? valor.map(item) : [];
}

const ETIQUETAS_METRICA: Record<string, string> = {
  activeMembers: 'Integrantes activos',
  assignedProblems: 'Problemas asignados',
  solvedProblems: 'Problemas resueltos',
  totalAttempts: 'Intentos registrados',
  attempts: 'Intentos registrados',
  solveRate: 'Tasa de resolución',
  coveragePercentage: 'Cobertura',
};

function metricas(valor: unknown): { label: string; value: string }[] {
  if (Array.isArray(valor)) {
    return valor.map((m) => {
      const o = (m ?? {}) as Record<string, unknown>;
      return { label: texto(o['label'] ?? o['name']) ?? 'Métrica', value: texto(o['value']) ?? '—' };
    });
  }
  if (valor && typeof valor === 'object') {
    return Object.entries(valor as Record<string, unknown>)
      .filter(([, v]) => texto(v) !== null)
      .map(([k, v]) => ({ label: ETIQUETAS_METRICA[k] ?? k, value: texto(v) as string }));
  }
  return [];
}

export function mapSummary(body: unknown): TeamSummary {
  const o = (body ?? {}) as Record<string, unknown>;
  const estado = o['status'];
  return {
    status: estado === 'OK' || estado === 'LIMITED_ACTIVITY' ? estado : 'NO_DATA',
    period: texto(o['period']) ?? (o['period'] && typeof o['period'] === 'object' ? periodoObjeto(o['period'] as Record<string, unknown>) : null),
    confirmed: items(o['confirmed']),
    needsEvidence: items(o['needsEvidence']),
    strengths: items(o['strengths']),
    toReinforce: items(o['toReinforce']),
    unavailable: Array.isArray(o['unavailable']) ? o['unavailable'].map((u) => item(u).title) : [],
    metrics: metricas(o['metrics']),
  };
}

function periodoObjeto(p: Record<string, unknown>): string | null {
  const desde = texto(p['from'] ?? p['start']);
  const hasta = texto(p['to'] ?? p['end']);
  return desde || hasta ? `${desde ?? '…'} – ${hasta ?? '…'}` : null;
}

export function summaryError(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) return 'Solo el coach dueño del grupo puede ver este resumen.';
  return apiError(error);
}

const DEMO: TeamSummary = {
  status: 'OK',
  period: 'Últimos 30 días',
  confirmed: [{ title: 'La mayoría del grupo resolvió problemas esta semana', detail: null, evidence: '9 de 12 integrantes con al menos un envío aceptado' }],
  needsEvidence: [],
  strengths: [{ title: 'Grafos', detail: 'Alta cobertura del tema', evidence: '85 % de los problemas resueltos' }],
  toReinforce: [{ title: 'Programación dinámica', detail: 'Baja cobertura', evidence: '30 % de los problemas resueltos' }],
  unavailable: [],
  metrics: [{ label: 'Integrantes activos', value: '12' }, { label: 'Problemas resueltos', value: '48' }],
};

@Injectable({ providedIn: 'root' })
export class TeamSummaryApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);
  private readonly session = inject(Session);

  summary(teamId: number): Observable<TeamSummary> {
    if (this.session.demo()) return of({ ...DEMO });
    return new Observable((subscriber) =>
      this.http.get<unknown>(`${this.url}/analytics/teams/${teamId}/summary`, { timeout: 20000 }).subscribe({
        next: (body) => { subscriber.next(mapSummary(body)); subscriber.complete(); },
        error: (error: unknown) => subscriber.error(error),
      }),
    );
  }
}
