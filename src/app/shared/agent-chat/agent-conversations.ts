import { Injectable, effect, inject, untracked } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Subscription, finalize } from 'rxjs';
import { AgentResponse, ConversationDetail, ConversationPage, ConversationSummary } from '../../core/agent-api';
import { AgentChatStore } from '../../core/agent-chat-store';
import { API_URL, apiError, fieldErrors } from '../../core/api';
import { AgentDoneMarks } from './agent-done';

export const HISTORY_PAGE_SIZE = 20;
const LEGACY_PREFIX = 'kodikalab.agent-chats.';
const MAX_TITLE = 60;
const REQUEST_TIMEOUT_MS = 20_000;

/** Chats used to be kept in this browser; the server keeps them now and the old ones are not migrated. */
function dropLegacyChats(): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;
    const stale: string[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key?.startsWith(LEGACY_PREFIX)) stale.push(key);
    }
    stale.forEach((key) => storage.removeItem(key));
  } catch {
    // Nothing to clean when storage is unavailable.
  }
}

/** An old destination would move the user again when the conversation is reopened. */
function withoutNavigation(response: AgentResponse | undefined): AgentResponse | undefined {
  if (!response?.navigation) return response;
  const { navigation: _moved, ...rest } = response;
  return rest;
}

/** The server explanation wins, whatever the status. */
function failure(error: unknown): string {
  const message: unknown = error instanceof HttpErrorResponse ? error.error?.message : null;
  return fieldErrors(error)['title'] ?? (typeof message === 'string' && message.trim() ? message : apiError(error));
}

const isMissing = (error: unknown) => error instanceof HttpErrorResponse && error.status === 404;

/**
 * The user's conversations, kept by the server so they follow the account across reloads and devices. It lives apart
 * from the chat store because only the chat screen needs it, and the store is part of the initial bundle.
 */
@Injectable({ providedIn: 'root' })
export class AgentConversations {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);
  private readonly store = inject(AgentChatStore);
  private readonly marks = inject(AgentDoneMarks);

  /** The server's conversations of the signed-in account, the most recent first. */
  readonly history = this.store.state<ConversationSummary[]>(() => []);
  readonly loaded = this.store.state(() => false);
  readonly loading = this.store.state(() => false);
  readonly loadFailure = this.store.state<string | null>(() => null);
  /** Failure of the last rename or delete. */
  readonly notice = this.store.state<string | null>(() => null);
  private readonly nextPage = this.store.state(() => 0);
  private readonly totalPages = this.store.state(() => 0);
  private readonly restored = this.store.state(() => false);
  private opener?: Subscription;

  hasMore(): boolean {
    return this.nextPage() < this.totalPages();
  }

  constructor() {
    dropLegacyChats();
    // Shows the conversation at the top of the list without asking the server again.
    effect(() => {
      const answered = this.store.answered();
      if (answered) untracked(() => this.touch(answered.id, answered.message));
    });
  }

  private get endpoint(): string {
    return `${this.url}/agent/conversations`;
  }

  /** Loads the first page once per account. */
  ensure(): void {
    if (this.store.email() && !this.loaded() && !this.loading() && !this.loadFailure()) this.load();
  }

  load(): void {
    this.fetchPage(0);
  }

  loadMore(): void {
    if (this.hasMore() && !this.loading()) this.fetchPage(this.nextPage());
  }

  private fetchPage(page: number): void {
    if (!this.store.email()) return;
    const owner = this.store.identity();
    this.loading.set(true);
    this.loadFailure.set(null);
    this.http.get<ConversationPage>(this.endpoint, {
      params: { page, size: HISTORY_PAGE_SIZE }, timeout: REQUEST_TIMEOUT_MS,
    }).subscribe({
      next: (result) => {
        if (this.store.identity() !== owner) return;
        const known = new Set(this.history().map((chat) => chat.id));
        this.history.set(page === 0 ? result.content : [...this.history(), ...result.content.filter((chat) => !known.has(chat.id))]);
        this.nextPage.set(result.page + 1);
        this.totalPages.set(result.totalPages);
        this.loaded.set(true);
        this.loading.set(false);
        if (page === 0) this.restoreLast();
      },
      error: (error: unknown) => {
        if (this.store.identity() !== owner) return;
        this.loadFailure.set(failure(error));
        this.loading.set(false);
      },
    });
  }

  /** Brings back the conversation the user had open before reloading, once and only if the screen is still empty. */
  private restoreLast(): void {
    if (this.restored()) return;
    this.restored.set(true);
    const last = this.store.lastChat();
    if (last && !this.store.activeChatId() && !this.store.messages().length && !this.store.sending()) this.open(last, true);
  }

  /** Reads a conversation from the server. `quiet` is for the automatic reopening: a failure shows nothing. */
  open(id: string, quiet = false): void {
    if (this.store.sending() || !this.store.email()) return;
    const owner = this.store.identity();
    this.opener?.unsubscribe();
    this.store.opening.set(true);
    this.notice.set(null);
    this.opener = this.http.get<ConversationDetail>(`${this.endpoint}/${encodeURIComponent(id)}`, {
      timeout: REQUEST_TIMEOUT_MS,
    }).pipe(finalize(() => {
      if (this.store.identity() === owner) this.store.opening.set(false);
    })).subscribe({
      next: (detail: ConversationDetail) => {
        if (this.store.identity() !== owner) return;
        this.store.openDetail({
          ...detail,
          messages: detail.messages.map((item) => ({ ...item, response: withoutNavigation(item.response) })),
        });
      },
      error: (error: unknown) => {
        if (this.store.identity() !== owner) return;
        if (isMissing(error)) {
          this.history.update((list) => list.filter((chat) => chat.id !== id));
          if (this.store.lastChat() === id) this.store.rememberLast(null);
        }
        if (!quiet) this.store.error.set(failure(error));
      },
    });
  }

  rename(id: string, title: string, done?: () => void): void {
    const next = title.trim();
    if (!next) {
      this.notice.set('Escribe un título para el chat.');
      return;
    }
    this.notice.set(null);
    this.http.patch<ConversationSummary>(`${this.endpoint}/${encodeURIComponent(id)}`, { title: next }, {
      timeout: REQUEST_TIMEOUT_MS,
    }).subscribe({
      next: (summary) => {
        this.history.update((list) => list.map((chat) => (chat.id === id ? { ...chat, ...summary } : chat)));
        done?.();
      },
      error: (error: unknown) => this.notice.set(failure(error)),
    });
  }

  remove(id: string, done?: () => void): void {
    this.notice.set(null);
    const forget = () => {
      this.history.update((list) => list.filter((chat) => chat.id !== id));
      this.store.forget(id);
      this.marks.forget(id);
      done?.();
    };
    this.http.delete<void>(`${this.endpoint}/${encodeURIComponent(id)}`, { timeout: REQUEST_TIMEOUT_MS }).subscribe({
      next: forget,
      error: (error: unknown) => {
        if (isMissing(error)) forget();
        this.notice.set(failure(error));
      },
    });
  }

  private touch(id: string, firstMessage: string): void {
    const now = new Date().toISOString();
    const known = this.history().find((chat) => chat.id === id);
    const title = firstMessage.length > MAX_TITLE ? `${firstMessage.slice(0, MAX_TITLE - 1)}…` : firstMessage;
    const entry: ConversationSummary = known
      ? { ...known, updatedAt: now }
      : { id, title, createdAt: now, updatedAt: now };
    this.history.update((list) => [entry, ...list.filter((chat) => chat.id !== id)]);
  }
}
