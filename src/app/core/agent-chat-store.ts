import { Injectable, computed, effect, inject, linkedSignal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { AgentApi, AgentResponse, AgentAction } from './agent-api';
import { apiError } from './api';
import { Session } from './session';

export interface AgentChatMessage {
  id: number;
  author: 'user' | 'agent';
  text: string;
  response?: AgentResponse;
  operationResult?: boolean;
}

/** A conversation kept in this browser only; the server does not store conversations yet. */
export interface SavedChat {
  id: string;
  title: string;
  updatedAt: number;
  conversationId: string | null;
  messages: AgentChatMessage[];
}

export const MAX_SAVED_CHATS = 30;
const MAX_TITLE = 60;
const STORAGE_PREFIX = 'kodikalab.agent-chats.';

const isMessage = (value: unknown): value is AgentChatMessage => {
  const message = value as AgentChatMessage | null;
  return !!message && typeof message.id === 'number' && typeof message.text === 'string' &&
    (message.author === 'user' || message.author === 'agent');
};

/** Storage can hold anything: only well-formed chats are shown. */
function readChats(email: string): SavedChat[] {
  try {
    const stored: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_PREFIX + email) ?? '[]');
    return Array.isArray(stored)
      ? stored.filter((chat: SavedChat) => !!chat && typeof chat.id === 'string' && typeof chat.title === 'string' &&
          Array.isArray(chat.messages) && chat.messages.every(isMessage)).slice(0, MAX_SAVED_CHATS)
      : [];
  } catch {
    return [];
  }
}

function writeChats(email: string, chats: SavedChat[]): void {
  try {
    if (chats.length) globalThis.localStorage?.setItem(STORAGE_PREFIX + email, JSON.stringify(chats));
    else globalThis.localStorage?.removeItem(STORAGE_PREFIX + email);
  } catch {
    // Storage may be full or disabled: the chats stay in memory.
  }
}

/** A saved destination would move the user again when the chat is reopened. */
function withoutNavigation(message: AgentChatMessage): AgentChatMessage {
  if (!message.response?.navigation) return message;
  const { navigation: _moved, ...response } = message.response;
  return { ...message, response };
}

const DEMO_MESSAGE = 'Demostración: el asistente necesita una sesión real. Inicia sesión para usarlo.';

/** 429 and 503 carry an explanation meant for the user (limit reached, assistant disabled or unavailable). */
function chatError(error: unknown): string {
  if (error instanceof HttpErrorResponse && (error.status === 429 || error.status === 503)) {
    const message: unknown = error.error?.message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return apiError(error);
}

/** The conversation shared by the assistant page and the floating panel, and the chats saved in this browser. */
@Injectable({ providedIn: 'root' })
export class AgentChatStore {
  private readonly api = inject(AgentApi);
  private readonly session = inject(Session);
  private readonly identity = computed(() => `${this.session.demo() ?? ''}|${this.session.account()?.email ?? ''}`);

  private sessionState<T>(initial: () => T) {
    // Reset synchronously on session changes, so one account never sees another's conversation.
    return linkedSignal({ source: this.identity, computation: initial });
  }

  readonly messages = this.sessionState<AgentChatMessage[]>(() => []);
  private readonly latestAction = computed(() =>
    this.messages().slice().reverse().find(m => m.response?.action)?.response?.action);
  /** The answer that has just arrived, as opposed to one shown by reopening a chat. */
  readonly arrived = this.sessionState<number | null>(() => null);
  readonly draft = this.sessionState(() => '');
  readonly teamId = this.sessionState<number | null>(() => null);
  readonly error = this.sessionState<string | null>(() => null);
  readonly sending = this.sessionState(() => false);
  readonly panelOpen = this.sessionState(() => false);
  /** The message that could not be sent, offered again next to the error. */
  readonly failed = this.sessionState<string | null>(() => null);
  /** Boxes ticked inside the answers. They live here so they survive closing and reopening the panel. */
  private readonly checked = this.sessionState<ReadonlySet<string>>(() => new Set());
  private readonly conversationId = this.sessionState<string | null>(() => null);

  private readonly email = computed(() => (this.session.demo() ? '' : this.session.account()?.email ?? ''));
  /** Saved chats of the signed-in account, the most recent first. */
  readonly history = linkedSignal({
    source: this.email,
    computation: (email: string) => (email ? readChats(email) : []),
  });
  /** The saved chat on screen; `null` while it is new. */
  readonly activeChatId = this.sessionState<string | null>(() => null);

  private readonly actionClock = this.sessionState(() => Date.now());
  readonly actionBusy = this.sessionState<string | null>(() => null);
  private actionRequest?: Subscription;
  private actionOwner = '';
  private pending?: Subscription;
  private pendingOwner = '';
  private nextId = 0;

  constructor() {
    effect(cleanup => {
      if (this.latestAction()?.status !== 'PENDING') return;
      const timer = setInterval(() => this.actionClock.set(Date.now()), 1000);
      cleanup(() => clearInterval(timer));
    });
    effect(() => {
      if (this.identity() !== this.pendingOwner) this.pending?.unsubscribe();
      if (this.identity() !== this.actionOwner) this.actionRequest?.unsubscribe();
    });
  }

  /** Returns `false` when nothing was sent. */
  send(text: string): boolean {
    const message = text.trim();
    if (!message || this.sending()) return false;
    if (this.session.demo()) {
      this.error.set(DEMO_MESSAGE);
      return false;
    }
    const conversationId = this.conversationId();
    const teamId = this.teamId();
    const id = this.takeId();
    this.messages.update((list) => [...list, { id, author: 'user', text: message }]);
    // A suggestion or a retry must not wipe what the user is writing.
    if (this.draft().trim() === message) this.draft.set('');
    this.error.set(null);
    this.failed.set(null);
    this.sending.set(true);
    this.pendingOwner = this.identity();
    this.pending = this.api.chat({
      message,
      ...(conversationId ? { conversationId } : {}),
      ...(teamId ? { teamId } : {}),
    }).subscribe({
      next: (response) => {
        this.conversationId.set(response.conversationId);
        const answerId = this.takeId();
        this.messages.update((list) =>
          [...list, { id: answerId, author: 'agent', text: response.message, response }]);
        this.arrived.set(answerId);
        this.sending.set(false);
        this.save();
      },
      error: (error: unknown) => {
        // The text goes back to the box so it can be sent again without a duplicate in the history.
        this.messages.update((list) => list.filter((item) => item.id !== id));
        if (!this.draft().trim()) this.draft.set(message);
        this.failed.set(message);
        this.error.set(chatError(error));
        this.sending.set(false);
      },
    });
    return true;
  }

  actionState(action: AgentAction): NonNullable<AgentAction['status']> {
    this.actionClock();
    const state = action.status ?? 'PENDING';
    if (state !== 'PENDING') return state;
    if (this.latestAction()?.actionId !== action.actionId) return 'CANCELLED';
    return Date.parse(action.expiresAt) <= Date.now() ? 'EXPIRED' : 'PENDING';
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
    if (decision === 'confirm') { this.updateAction(actionId, 'UNKNOWN'); this.save(); }
    this.actionRequest = this.api.decide(conversationId, actionId, decision).subscribe({
      next: response => {
        if (this.identity() !== owner || this.conversationId() !== conversationId) return;
        this.actionBusy.set(null);
        this.updateAction(actionId, response.action?.status ?? (decision === 'confirm' ? 'EXECUTED' : 'CANCELLED'));
        this.messages.update(list => [...list, { id: this.takeId(), author: 'agent', text: response.message, operationResult: true }]);
        this.save();
      },
      error: (error: unknown) => {
        if (this.identity() !== owner || this.conversationId() !== conversationId) return;
        this.actionBusy.set(null);
        const uncertain = decision === 'confirm' && (!(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500 || error.status === 409);
        this.updateAction(actionId, uncertain ? 'UNKNOWN' : 'FAILED');
        this.error.set(chatError(error));
        this.save();
      },
    });
  }

  recover(actionId: string): void { this.decide(actionId, 'confirm', true); }

  private updateAction(actionId: string, status: NonNullable<AgentAction['status']>): void {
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
    return asked !== undefined && this.send(asked.text);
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

  /** Leaves the current chat saved and starts an empty one. */
  newChat(): void {
    this.reset();
  }

  openChat(id: string): void {
    const chat = this.history().find((saved) => saved.id === id);
    if (!chat) return;
    this.reset();
    this.activeChatId.set(chat.id);
    this.conversationId.set(chat.conversationId);
    this.messages.set(chat.messages);
  }

  removeChat(id: string): void {
    if (this.activeChatId() === id) this.reset();
    this.keep(this.history().filter((chat) => chat.id !== id));
  }

  clearHistory(): void {
    this.reset();
    this.keep([]);
  }

  /** Ids only grow, also across reloads, so a saved message is never mistaken for a new one. */
  private takeId(): number {
    const saved = this.history().flatMap((chat) => chat.messages.map((message) => message.id));
    this.nextId = Math.max(this.nextId, 0, ...saved) + 1;
    return this.nextId;
  }

  private save(): void {
    if (!this.email()) return;
    const messages = this.messages().map(withoutNavigation);
    const first = messages.find((message) => message.author === 'user')?.text ?? 'Conversación';
    const id = this.activeChatId() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.activeChatId.set(id);
    const chat: SavedChat = {
      id,
      title: first.length > MAX_TITLE ? `${first.slice(0, MAX_TITLE - 1)}…` : first,
      updatedAt: Date.now(),
      conversationId: this.conversationId(),
      messages,
    };
    this.keep([chat, ...this.history().filter((saved) => saved.id !== id)].slice(0, MAX_SAVED_CHATS));
  }

  private keep(chats: SavedChat[]): void {
    this.history.set(chats);
    if (this.email()) writeChats(this.email(), chats);
  }

  /** Empties the screen; saved chats stay. */
  reset(): void {
    this.pending?.unsubscribe();
    this.actionBusy.set(null);
    this.activeChatId.set(null);
    this.conversationId.set(null);
    this.messages.set([]);
    this.draft.set('');
    this.error.set(null);
    this.failed.set(null);
    this.checked.set(new Set());
    this.sending.set(false);
  }
}
