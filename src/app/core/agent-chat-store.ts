import { Injectable, computed, effect, inject, linkedSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription, filter, finalize, map } from 'rxjs';
import { AgentAction, AgentApi, AgentResponse, ConversationDetail } from './agent-api';
import { apiError } from './api';
import { Session } from './session';

export interface AgentChatMessage {
  id: number;
  author: 'user' | 'agent';
  text: string;
  response?: AgentResponse;
  operationResult?: boolean;
  /** The user said it instead of typing it; its answer may be read out loud. */
  viaVoice?: boolean;
}

const LAST_PREFIX = 'kodikalab.agent-last.';
const ACTIONS_PREFIX = 'kodikalab.agent-actions.';
const MAX_RESOLVED = 50;

type ActionStatus = NonNullable<AgentAction['status']>;

const DEMO_MESSAGE = 'Demostración: el asistente necesita una sesión real. Inicia sesión para usarlo.';
export const TIMEOUT_MESSAGE = 'El asistente tardó demasiado en responder. Intenta con una pregunta más concreta.';

/** Storage may be disabled, full or hold anything: every access is guarded. */
export function readStorage(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
  } catch {
    // The convenience is lost, nothing else.
  }
}

/** Retrying makes no sense when the server refused the request itself (400, 401, 403, 404). */
function chatError(error: unknown): { message: string; retryable: boolean } {
  const http = error instanceof HttpErrorResponse ? error : null;
  const named = (http?.error ?? error) as { name?: string; message?: unknown } | null;
  if (named?.name === 'TimeoutError') return { message: TIMEOUT_MESSAGE, retryable: true };
  const message = typeof http?.error?.message === 'string' && http.error.message.trim() ? http.error.message : null;
  const status = http?.status ?? 0;
  return {
    message: message ?? apiError(error),
    retryable: status < 400 || status > 404,
  };
}

/**
 * The conversation shared by the assistant page and the floating panel, and the list of the user's conversations,
 * which the server keeps so they follow the account across reloads and devices.
 */
@Injectable({ providedIn: 'root' })
export class AgentChatStore {
  private readonly api = inject(AgentApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly identity = computed(() => `${this.session.demo() ?? ''}|${this.session.account()?.email ?? ''}`);

  /** State that starts over when the account changes; shared with the conversations list. */
  state<T>(initial: () => T) {
    // Reset synchronously on session changes, so one account never sees another's conversation.
    return linkedSignal({ source: this.identity, computation: initial });
  }

  readonly messages = this.state<AgentChatMessage[]>(() => []);
  private readonly latestAction = computed(() =>
    this.messages().slice().reverse().find((m) => m.response?.action)?.response?.action);
  /** The answer that has just arrived, as opposed to one shown by reopening a chat. */
  /** Set when an answer arrives, so the list of conversations can show its conversation first. */
  readonly answered = this.state<{ id: string; message: string } | null>(() => null);
  readonly arrived = this.state<number | null>(() => null);
  readonly draft = this.state(() => '');
  readonly teamId = this.state<number | null>(() => null);
  readonly error = this.state<string | null>(() => null);
  readonly sending = this.state(() => false);
  readonly panelOpen = this.state(() => false);
  /** The message that could not be sent, offered again next to the error when sending it again may work. */
  readonly failed = this.state<string | null>(() => null);
  /** Boxes ticked inside the answers. They live here so they survive closing and reopening the panel. */
  private readonly checked = this.state<ReadonlySet<string>>(() => new Set());
  private readonly conversationId = this.state<string | null>(() => null);

  readonly email = computed(() => (this.session.demo() ? '' : this.session.account()?.email ?? ''));
  /** A conversation is being read from the server. */
  readonly opening = this.state(() => false);
  /** The conversation on screen; `null` while it is new. */
  readonly activeChatId = computed(() => this.conversationId());

  /** Group the user has open (`/grupos/:id`); practitioners send it so the assistant knows the context. */
  private readonly openGroup = toSignal(
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd), map((event) => event.urlAfterRedirects)),
    { initialValue: this.router.url },
  );

  /**
   * What the user already did with each proposal. The server keeps the proposal as it was offered, so reopening a
   * conversation must not make a confirmed or cancelled action look pending again.
   */
  private readonly resolved = this.state<Record<string, ActionStatus>>(() => this.readResolved());
  private readonly actionClock = this.state(() => Date.now());
  readonly actionBusy = this.state<string | null>(() => null);
  private actionRequest?: Subscription;
  private actionOwner = '';
  private pending?: Subscription;
  private pendingOwner = '';
  private nextId = 0;

  constructor() {
    effect(cleanup => {
      const latest = this.latestAction();
      if (!latest || (latest.status ?? 'PENDING') !== 'PENDING') return;
      const timer = setInterval(() => this.actionClock.set(Date.now()), 1000);
      cleanup(() => clearInterval(timer));
    });
    effect(() => {
      if (this.identity() !== this.pendingOwner) this.pending?.unsubscribe();
      if (this.identity() !== this.actionOwner) this.actionRequest?.unsubscribe();
    });
  }

  /** The team the request is about: the coach's choice, or the group a practitioner has open. */
  private currentTeam(): number | null {
    if (this.session.account()?.role === 'COACH') return this.teamId();
    const match = /^\/grupos\/(\d+)(?:[/?#]|$)/.exec(this.openGroup());
    return match ? Number(match[1]) : null;
  }

  /** Returns `false` when nothing was sent. `viaVoice` marks a message that was dictated and sent by voice. */
  send(text: string, viaVoice = false): boolean {
    const message = text.trim();
    if (!message || this.sending() || this.opening()) return false;
    if (this.session.demo()) {
      this.error.set(DEMO_MESSAGE);
      return false;
    }
    const conversationId = this.conversationId();
    const teamId = this.currentTeam();
    const id = this.takeId();
    this.messages.update((list) => [...list, { id, author: 'user', text: message, ...(viaVoice ? { viaVoice } : {}) }]);
    // A suggestion or a retry must not wipe what the user is writing.
    if (this.draft().trim() === message) this.draft.set('');
    this.error.set(null);
    this.failed.set(null);
    this.sending.set(true);
    this.pendingOwner = this.identity();
    const owner = this.pendingOwner;
    this.pending = this.api.chat({
      message,
      ...(conversationId ? { conversationId } : {}),
      ...(teamId ? { teamId } : {}),
    }).pipe(finalize(() => {
      // Whatever ends the request, the loading state ends with it.
      if (this.identity() === owner) this.sending.set(false);
    })).subscribe({
      next: (response) => {
        this.conversationId.set(response.conversationId);
        const answerId = this.takeId();
        this.messages.update((list) =>
          [...list, { id: answerId, author: 'agent', text: response.message, response }]);
        this.arrived.set(answerId);
        this.sending.set(false);
        this.answered.set({ id: response.conversationId, message });
        this.rememberLast(response.conversationId);
      },
      error: (error: unknown) => {
        // The text goes back to the box so it can be sent again without a duplicate in the history.
        this.messages.update((list) => list.filter((item) => item.id !== id));
        if (!this.draft().trim()) this.draft.set(message);
        const { message: text, retryable } = chatError(error);
        this.failed.set(retryable ? message : null);
        this.error.set(text);
        this.sending.set(false);
      },
    });
    return true;
  }

  actionState(action: AgentAction): ActionStatus {
    this.actionClock();
    const state = this.resolved()[action.actionId] ?? action.status ?? 'PENDING';
    if (state !== 'PENDING') return state;
    if (this.latestAction()?.actionId !== action.actionId) return 'CANCELLED';
    return Date.parse(action.expiresAt) <= Date.now() ? 'EXPIRED' : 'PENDING';
  }

  /** Milliseconds until a proposal expires; whoever reads it is refreshed while the proposal is pending. */
  timeLeft(action: AgentAction): number {
    this.actionClock();
    return Date.parse(action.expiresAt) - Date.now();
  }

  decide(actionId: string, decision: 'confirm' | 'reject', recovering = false): void {
    const conversationId = this.conversationId();
    const action = this.messages().find(m => m.response?.action?.actionId === actionId)?.response?.action;
    if (this.session.demo() || !conversationId || !action || this.actionBusy() || this.sending() || this.actionState(action) !== (recovering ? 'UNKNOWN' : 'PENDING')) return;
    const owner = this.identity();
    this.actionOwner = owner;
    this.actionBusy.set(actionId);
    this.error.set(null);
    this.actionRequest?.unsubscribe();
    if (decision === 'confirm') this.updateAction(actionId, 'UNKNOWN');
    this.actionRequest = this.api.decide(conversationId, actionId, decision).subscribe({
      next: response => {
        if (this.identity() !== owner || this.conversationId() !== conversationId) return;
        this.actionBusy.set(null);
        this.updateAction(actionId, response.action?.status ?? (decision === 'confirm' ? 'EXECUTED' : 'CANCELLED'));
        this.messages.update(list => [...list, { id: this.takeId(), author: 'agent', text: response.message, operationResult: true }]);
      },
      error: (error: unknown) => {
        if (this.identity() !== owner || this.conversationId() !== conversationId) return;
        this.actionBusy.set(null);
        const uncertain = decision === 'confirm' && (!(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500 || error.status === 409);
        this.updateAction(actionId, uncertain ? 'UNKNOWN' : 'FAILED');
        this.error.set(chatError(error).message);
      },
    });
  }

  recover(actionId: string): void { this.decide(actionId, 'confirm', true); }

  private readResolved(): Record<string, ActionStatus> {
    try {
      const stored: unknown = JSON.parse(readStorage(ACTIONS_PREFIX + this.email()) ?? '{}');
      return stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Record<string, ActionStatus>) : {};
    } catch {
      return {};
    }
  }

  private updateAction(actionId: string, status: ActionStatus): void {
    const next = { ...this.resolved(), [actionId]: status };
    const kept = Object.fromEntries(Object.entries(next).slice(-MAX_RESOLVED));
    this.resolved.set(kept);
    if (this.email()) writeStorage(ACTIONS_PREFIX + this.email(), JSON.stringify(kept));
    this.messages.update(list => list.map(m => m.response?.action?.actionId === actionId
      ? { ...m, response: { ...m.response, action: { ...m.response.action, status } } } : m));
  }

  retryFailed(): boolean {
    const message = this.failed();
    return message !== null && this.send(message);
  }

  /** Sends again the user message that produced an answer. */
  retry(answerId: number): boolean {
    const list = this.messages();
    const index = list.findIndex((item) => item.id === answerId && item.author === 'agent' && !item.response?.action && !item.operationResult);
    const asked = index < 0 ? undefined : list.slice(0, index).reverse().find((item) => item.author === 'user');
    return asked !== undefined && this.send(asked.text, asked.viaVoice);
  }

  isChecked(key: string): boolean {
    return this.checked().has(key);
  }

  setChecked(key: string, value: boolean): void {
    this.checked.update((current) => {
      const next = new Set(current);
      if (value) next.add(key);
      else next.delete(key);
      return next;
    });
  }

  /** Leaves the current conversation (the server keeps it) and starts an empty one. */
  newChat(): void {
    this.reset();
    this.rememberLast(null);
  }

  /** Shows a conversation read from the server; the caller has already taken what must not be replayed out of it. */
  openDetail(detail: ConversationDetail): void {
    this.reset();
    this.conversationId.set(detail.id);
    this.messages.set(detail.messages.map((item): AgentChatMessage => ({
      id: this.takeId(), author: item.role === 'USER' ? 'user' : 'agent', text: item.content,
      ...(item.role === 'ASSISTANT' && item.response ? { response: item.response } : {}),
    })));
    this.rememberLast(detail.id);
  }

  /** A conversation that no longer exists: its marks go, and the screen is cleared when it was the open one. */
  forget(id: string): void {
    if (this.conversationId() === id) {
      this.reset();
      this.rememberLast(null);
    }
  }

  lastChat(): string | null {
    return readStorage(LAST_PREFIX + this.email());
  }

  /** Ids only grow, also across conversations, so a reopened message is never mistaken for a new one. */
  private takeId(): number {
    this.nextId = Math.max(this.nextId, 0, ...this.messages().map((message) => message.id)) + 1;
    return this.nextId;
  }

  rememberLast(id: string | null): void {
    if (this.email()) writeStorage(LAST_PREFIX + this.email(), id);
  }

  /** Empties the screen; the conversations stay on the server. */
  reset(): void {
    this.pending?.unsubscribe();
    this.actionBusy.set(null);
    this.conversationId.set(null);
    this.messages.set([]);
    this.draft.set('');
    this.error.set(null);
    this.failed.set(null);
    this.checked.set(new Set());
    this.sending.set(false);
    this.opening.set(false);
  }
}
