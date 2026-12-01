import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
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

/** Only `conversationId`, `agent` and `message` are always present. */
export interface AgentResponse {
  conversationId: string;
  agent: string;
  message: string;
  teams?: AgentTeam[];
  problems?: AgentProblem[];
  chart?: AgentChart;
  action?: AgentAction;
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
}
