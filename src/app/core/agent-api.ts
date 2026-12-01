import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API_URL } from './api';

/** Contract of `POST /agent/chat` (backend `docs/agent/contract.md`). */

export interface AgentChatRequest {
  message: string;
  conversationId?: string;
  teamId?: number;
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
  problems?: AgentProblem[];
  chart?: AgentChart;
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

  chat(request: AgentChatRequest) {
    return this.http.post<AgentResponse>(`${this.url}/agent/chat`, request, { timeout: AGENT_TIMEOUT_MS });
  }

}
