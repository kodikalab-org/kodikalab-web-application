import { Icon } from '../icon/icon';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { AgentChatStore } from '../../core/agent-chat-store';

/** Chats saved in this browser: open, delete and start a new one. */
@Component({
  selector: 'app-agent-history',
  imports: [Icon, MatButtonModule],
  host: { class: 'flex min-h-0 flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button mat-flat-button type="button" class="w-full shrink-0" [disabled]="store.sending()" (click)="store.newChat()">
      <app-icon name="plus" />Nuevo chat
    </button>
    <nav class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto" aria-label="Chats guardados">
      @for (chat of store.history(); track chat.id) {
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
            [disabled]="store.sending()"
            (click)="store.openChat(chat.id)"
          >
            {{ chat.title }}
          </button>
          <button
            type="button"
            class="mr-1 size-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent text-kl-muted hover:bg-white/10 hover:text-kl-danger"
            [attr.aria-label]="'Borrar chat ' + chat.title"
            [disabled]="store.sending()"
            (click)="store.removeChat(chat.id)"
          >
            <app-icon name="trash" [size]="16" />
          </button>
        </div>
      }
    </nav>
    @if (confirming()) {
      <div class="flex shrink-0 flex-wrap items-center gap-1 text-xs" role="alert">
        <span class="text-kl-body">¿Borrar todos los chats?</span>
        <button mat-button type="button" [disabled]="store.sending()" (click)="clear()">Sí, borrar</button>
        <button mat-button type="button" (click)="confirming.set(false)">Cancelar</button>
      </div>
    } @else if (store.history().length) {
      <button mat-button type="button" class="shrink-0" [disabled]="store.sending()" (click)="confirming.set(true)">
        <app-icon name="trash" [size]="16" />Borrar historial
      </button>
    }
    <p class="m-0 shrink-0 text-[11px] leading-4 text-kl-muted">
      Historial guardado solo en este navegador. Los criterios de búsqueda de grupos son temporales; no se conserva un historial general en el servidor.
    </p>`,
})
export class AgentHistory {
  protected readonly store = inject(AgentChatStore);
  protected readonly confirming = signal(false);

  protected clear(): void {
    this.confirming.set(false);
    this.store.clearHistory();
  }
}
