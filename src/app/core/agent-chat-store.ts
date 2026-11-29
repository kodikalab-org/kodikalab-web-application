import { Injectable, computed, effect, inject, linkedSignal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { AgentApi, AgentResponse } from './agent-api';
import { apiError } from './api';
import { Session } from './session';

export interface AgentChatMessage {
  id: number;
  author: 'user' | 'agent';
  text: string;
  response?: AgentResponse;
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

/** One conversation shared by the assistant page and the floating panel. */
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

  private pending?: Subscription;
  private pendingOwner = '';
  private nextId = 0;

  constructor() {
    effect(() => {
      if (this.identity() !== this.pendingOwner) this.pending?.unsubscribe();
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
    const id = ++this.nextId;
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
        this.messages.update((list) =>
          [...list, { id: ++this.nextId, author: 'agent', text: response.message, response }]);
        this.sending.set(false);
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

  retryFailed(): boolean {
    const message = this.failed();
    return message !== null && this.send(message);
  }

  /** Sends again the user message that produced an answer. */
  retry(answerId: number): boolean {
    const list = this.messages();
    const index = list.findIndex((item) => item.id === answerId && item.author === 'agent');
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

  reset(): void {
    this.pending?.unsubscribe();
    this.conversationId.set(null);
    this.messages.set([]);
    this.draft.set('');
    this.error.set(null);
    this.failed.set(null);
    this.checked.set(new Set());
    this.sending.set(false);
  }
}
