import { Icon } from '../icon/icon';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { AgentChatStore } from '../../core/agent-chat-store';
import { AgentConversations } from './agent-conversations';

/** The user's conversations, kept by the server: open, rename, delete and start a new one. */
@Component({
  selector: 'app-agent-history',
  imports: [Icon, MatButtonModule],
  host: { class: 'flex min-h-0 flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button mat-flat-button type="button" class="w-full shrink-0" [disabled]="busy()" (click)="store.newChat()">
      <app-icon name="plus" />Nuevo chat
    </button>
    <nav class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto" aria-label="Chats guardados">
      @for (chat of conv.history(); track chat.id) {
        @if (renaming() === chat.id) {
          <form class="flex shrink-0 items-center gap-1" (submit)="saveTitle($event, chat.id)">
            <input
              #title
              name="title"
              data-rename-input
              class="kl-agent-select min-w-0 flex-1"
              aria-label="Título del chat"
              maxlength="120"
              [value]="chat.title"
              (keydown.escape)="stopRenaming()"
            />
            <button type="submit" class="kl-icon-button" aria-label="Guardar título"><app-icon name="check" [size]="16" /></button>
            <button type="button" class="kl-icon-button" aria-label="Cancelar" (click)="stopRenaming()"><app-icon name="close" [size]="16" /></button>
          </form>
        } @else if (removing() === chat.id) {
          <div class="flex shrink-0 flex-wrap items-center gap-1 rounded-xl border border-solid border-kl-danger/50 px-3 py-2 text-xs" role="alert">
            <span class="text-kl-body">¿Borrar «{{ chat.title }}»?</span>
            <button mat-button type="button" data-confirm-delete (click)="confirmRemove(chat.id)">Sí, borrar</button>
            <button mat-button type="button" (click)="removing.set(null)">Cancelar</button>
          </div>
        } @else {
          <div
            class="group flex shrink-0 items-center rounded-xl border border-solid"
            [class]="chat.id === store.activeChatId() ? 'border-kl-accent-text/50 bg-kl-accent/25' : 'border-transparent hover:bg-white/6'"
          >
            <button
              type="button"
              data-chat
              class="min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent px-3 py-2.5 text-left font-body text-[13px] text-kl-body"
              [title]="chat.title"
              [attr.aria-current]="chat.id === store.activeChatId() ? 'true' : null"
              [disabled]="busy()"
              (click)="conv.open(chat.id)"
            >
              {{ chat.title }}
            </button>
            <button
              type="button"
              class="size-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent text-kl-muted hover:bg-white/10 hover:text-kl-body"
              [attr.aria-label]="'Renombrar chat ' + chat.title"
              [disabled]="busy()"
              (click)="startRenaming(chat.id)"
            >
              <app-icon name="edit" [size]="16" />
            </button>
            <button
              type="button"
              class="mr-1 size-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent text-kl-muted hover:bg-white/10 hover:text-kl-danger"
              [attr.aria-label]="'Borrar chat ' + chat.title"
              [disabled]="busy()"
              (click)="removing.set(chat.id)"
            >
              <app-icon name="trash" [size]="16" />
            </button>
          </div>
        }
      }
      @if (conv.loading()) {
        <p class="m-0 flex shrink-0 items-center gap-2 px-3 py-2 text-xs text-kl-muted" role="status" data-history-loading>
          <span class="kl-spinner" aria-hidden="true"></span>Cargando chats…
        </p>
      } @else if (conv.loadFailure(); as failure) {
        <div class="flex shrink-0 flex-wrap items-center gap-1 text-xs" role="alert" data-history-failure>
          <span class="text-kl-danger">{{ failure }}</span>
          <button mat-button type="button" (click)="conv.load()">Reintentar</button>
        </div>
      } @else if (conv.hasMore()) {
        <button mat-button type="button" class="shrink-0" data-load-more (click)="conv.loadMore()">Cargar más</button>
      } @else if (conv.loaded() && !conv.history().length) {
        <p class="m-0 px-3 py-2 text-xs text-kl-muted" data-history-empty>Todavía no tienes chats guardados.</p>
      }
    </nav>
    @if (conv.notice(); as notice) {
      <p class="m-0 shrink-0 text-xs wrap-anywhere text-kl-danger" role="alert" data-history-notice>{{ notice }}</p>
    }
    <p class="m-0 shrink-0 text-[11px] leading-4 text-kl-muted">
      Tus chats se guardan en tu cuenta: los encuentras al volver y desde otros dispositivos.
    </p>`,
})
export class AgentHistory {
  protected readonly store = inject(AgentChatStore);
  protected readonly conv = inject(AgentConversations);
  protected readonly renaming = signal<string | null>(null);
  protected readonly removing = signal<string | null>(null);

  protected busy(): boolean {
    return this.store.sending() || this.store.opening();
  }

  protected startRenaming(id: string): void {
    this.removing.set(null);
    this.renaming.set(id);
    // The input only exists after the next render.
    setTimeout(() => document.querySelector<HTMLInputElement>('[data-rename-input]')?.select());
  }

  protected stopRenaming(): void {
    this.renaming.set(null);
  }

  protected saveTitle(event: Event, id: string): void {
    event.preventDefault();
    const input = (event.target as HTMLFormElement).elements.namedItem('title') as HTMLInputElement;
    this.conv.rename(id, input.value, () => this.renaming.set(null));
  }

  protected confirmRemove(id: string): void {
    this.removing.set(null);
    this.conv.remove(id);
  }
}
