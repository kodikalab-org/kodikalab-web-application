import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { API_URL } from './api';

/** Contract of `POST /agent/chat` (backend `docs/agent/contract.md`). */

export interface AgentChatRequest {
  message: string;
  conversationId?: string;
  teamId?: number;
}

export interface AgentTeam {
  groupId: number;
  name: string;
  expectedLevel: string | null;
  sessionSchedule: string | null;
  /** Empty means an exact match. */
  differences: string[] | null;
  /** Shown as «Lleno» when both are present, as in Explorar. */
  activeMembers?: number | null;
  maxCapacity?: number | null;
}

export interface AgentProblem {
  /** `null` for a Codeforces problem that is not in the catalog yet. */
  problemId: number | null;
  title: string;
  url: string | null;
  topic: string;
  difficulty: string | null;
  reason: string;
  source: 'CATALOG' | 'CODEFORCES';
  /** Only in a contest preparation plan. */
  stage?: 'WARMUP' | 'LEVEL' | 'CHALLENGE';
}

export interface AgentChart {
  title: string;
  unit: string;
  labels: string[];
  values: number[];
}

export interface AgentAction {
  actionId: string;
  type: string;
  summary: string;
  expiresAt: string;
  status?: 'INCOMPLETE' | 'PENDING' | 'EXECUTING' | 'EXECUTED' | 'CANCELLED' | 'FAILED' | 'UNKNOWN' | 'EXPIRED';
}

/** A key of the allowed destinations; the application decides which route or section it is. */
export interface AgentDestination {
  destination: string;
  label: string;
}

/** One answer the user can pick instead of typing it; `message` is what gets sent. */
export interface AgentChoiceOption {
  label: string;
  detail: string | null;
  message: string;
}

export interface AgentChoices {
  prompt: string;
  /** At most 10. */
  options: AgentChoiceOption[];
}

/** Only `conversationId`, `agent` and `message` are always present. */
export interface AgentResponse {
  conversationId: string;
  agent: string;
  message: string;
  teams?: AgentTeam[];
  problems?: AgentProblem[];
  chart?: AgentChart;
  action?: AgentAction;
  choices?: AgentChoices;
  navigation?: AgentDestination;
  /** Offered when the requested destination is unknown or ambiguous. */
  navigationOptions?: AgentDestination[];
}

/** A saved conversation, as listed by `GET /agent/conversations`. */
export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationPage {
  content: ConversationSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/** `response` is the full answer, only on assistant messages. */
export interface ConversationMessage {
  id: number;
  role: 'USER' | 'ASSISTANT';
  content: string;
  response?: AgentResponse;
  createdAt: string;
}

export interface ConversationDetail extends ConversationSummary {
  messages: ConversationMessage[];
}

export const AGENT_MESSAGE_LIMIT = 1000;
/** One message can take several model calls, so it waits longer than the rest of the API. */
/** The backend gives up at 75 s, but one provider call in flight may run a little past it. */
export const AGENT_TIMEOUT_MS = 120_000;

/** Contract of `POST /agent/transcribe`. */
export interface AgentTranscript {
  transcript: string;
  language: string;
  durationMs: number | null;
}

/** Transcribing is quick, but the upload may be slow on a phone. */
export const TRANSCRIBE_TIMEOUT_MS = 60_000;

export const TRANSCRIBE_TIMEOUT_MESSAGE = 'La transcripción tardó demasiado. Inténtalo de nuevo.';

/** The server explains 400, 413, 429 and 503 in `message`; a failure without one gets a fixed text. */
export function transcribeError(error: unknown): string {
  const http = error instanceof HttpErrorResponse ? error : null;
  const named = (http?.error ?? error) as { name?: string } | null;
  if (named?.name === 'TimeoutError') return TRANSCRIBE_TIMEOUT_MESSAGE;
  const message: unknown = http?.error?.message;
  if (typeof message === 'string' && message.trim()) return message;
  switch (http?.status) {
    case 400: return 'No pudimos entender el audio. Inténtalo de nuevo.';
    case 413: return 'El audio es demasiado largo. Graba un mensaje más corto.';
    case 429: return 'Estás enviando muchas solicitudes. Espera un momento e inténtalo de nuevo.';
    case 503: return 'La transcripción por voz no está disponible en este momento.';
    default: return 'No pudimos conectar con el servidor. Inténtalo de nuevo.';
  }
}

@Injectable({ providedIn: 'root' })
export class AgentApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);

  /** Confirms or rejects the pending action of a conversation; the answer continues that conversation. */
  decide(conversationId: string, actionId: string, decision: 'confirm' | 'reject') {
    return this.http.post<AgentResponse>(`${this.url}/agent/${decision}`, { conversationId, actionId }, { timeout: AGENT_TIMEOUT_MS });
  }

  chat(request: AgentChatRequest) {
    return this.http.post<AgentResponse>(`${this.url}/agent/chat`, request, { timeout: AGENT_TIMEOUT_MS });
  }

  /** Turns a recording into text; the text still has to go through `chat`. */
  transcribe(audio: Blob, filename: string) {
    const body = new FormData();
    body.append('audio', audio, filename);
    return this.http.post<AgentTranscript>(`${this.url}/agent/transcribe`, body, { timeout: TRANSCRIBE_TIMEOUT_MS });
  }
}
