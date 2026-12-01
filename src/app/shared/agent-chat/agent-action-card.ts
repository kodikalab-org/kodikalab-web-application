import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { AgentAction } from '../../core/agent-api';
import { AgentChatStore } from '../../core/agent-chat-store';

/** The action the assistant proposes. It only runs when the user presses the button, never from the text. */
@Component({
  selector: 'app-agent-action-card',
  imports: [MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'us19-action-card wrap-anywhere block rounded-xl border border-solid border-kl-accent p-3' },
  template: `
    <p class="m-0">{{ action().summary }}</p>
    <p class="mt-1 mb-0 text-xs text-kl-muted">{{ action().type }} · Estado: {{ state() }}</p>
    <p class="mt-1 mb-0 text-xs text-kl-muted">Caduca: {{ action().expiresAt }}</p>
    @if (state() === 'PENDING' || store.actionBusy() === action().actionId) {
      <div class="mt-3 flex flex-wrap gap-2">
        <button mat-flat-button type="button" [disabled]="!!store.actionBusy() || store.sending()" (click)="store.decide(action().actionId, 'confirm')">Confirmar acción</button>
        <button mat-stroked-button type="button" [disabled]="!!store.actionBusy() || store.sending()" (click)="store.decide(action().actionId, 'reject')">Cancelar acción</button>
      </div>
    }
    @if (state() === 'UNKNOWN' && !store.actionBusy()) {
      <p class="text-sm text-kl-danger" role="alert">Resultado sin comprobar. No repitas la acción.</p>
      <button mat-stroked-button type="button" [disabled]="!!store.actionBusy()" (click)="store.recover(action().actionId)">Consultar resultado</button>
    }`,
})
export class AgentActionCard {
  protected readonly store = inject(AgentChatStore);
  readonly action = input.required<AgentAction>();

  protected state(): string {
    return this.store.actionBusy() === this.action().actionId ? 'EXECUTING' : this.store.actionState(this.action());
  }
}
