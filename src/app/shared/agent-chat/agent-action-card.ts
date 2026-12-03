import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AgentAction } from '../../core/agent-api';
import { AgentChatStore } from '../../core/agent-chat-store';
import { Icon, IconName } from '../icon/icon';
import { readableSummary } from './agent-action-text';

interface Kind { title: string; icon: IconName; }

const KINDS: Record<string, Kind> = {
  JOIN_GROUP: { title: 'Unirte a un grupo', icon: 'userPlus' },
  CREATE_GROUP: { title: 'Crear grupo', icon: 'users' },
  OFFICIAL_RESULT: { title: 'Registrar resultado oficial', icon: 'trophy' },
};
const OTHER: Kind = { title: 'Acción propuesta', icon: 'check' };

type State = NonNullable<AgentAction['status']>;

const NEUTRAL = 'border-kl-border-strong text-kl-muted';
const BAD = 'border-red-400/50 bg-red-400/10 text-red-300';
const WARN = 'border-amber-300/50 bg-amber-300/10 text-amber-200';
const BUSY = 'border-kl-accent-text/60 bg-kl-accent/25 text-kl-heading';

const STATES: Record<State, { label: string; style: string }> = {
  INCOMPLETE: { label: 'Incompleta', style: NEUTRAL },
  PENDING: { label: 'Pendiente', style: BUSY },
  EXECUTING: { label: 'Ejecutando…', style: BUSY },
  EXECUTED: { label: 'Completada', style: 'border-emerald-400/50 bg-emerald-400/10 text-emerald-300' },
  CANCELLED: { label: 'Cancelada', style: NEUTRAL },
  FAILED: { label: 'Fallida', style: BAD },
  EXPIRED: { label: 'Vencida', style: WARN },
  UNKNOWN: { label: 'Sin comprobar', style: WARN },
};

/** The action the assistant proposes. It only runs when the user presses the button, never from the text. */
@Component({
  selector: 'app-agent-action-card',
  imports: [Icon, MatButtonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'us19-action-card wrap-anywhere flex min-w-0 flex-col gap-3 rounded-2xl border border-solid border-kl-accent/70 bg-kl-surface/70 p-3' },
  template: `
    <div class="flex items-start gap-3">
      <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-kl-accent/25 text-kl-accent-link">
        <app-icon [name]="kind().icon" [size]="20" />
      </span>
      <div class="flex min-w-0 flex-1 flex-col items-start gap-1">
        <h3 class="m-0 text-sm leading-5 font-bold text-kl-heading">{{ kind().title }}</h3>
        <span data-action-state class="rounded-full border border-solid px-2.5 py-0.5 text-[11px] font-semibold" [class]="status().style">{{ status().label }}</span>
      </div>
    </div>
    <p class="m-0 leading-relaxed">{{ summary() }}</p>
    @if (expiry(); as text) {
      <p class="m-0 text-xs text-kl-muted tabular-nums">{{ text }}</p>
    }
    @if (state() === 'PENDING' || state() === 'EXECUTING') {
      <!-- A narrow card stacks the buttons; their labels are never broken mid-word. -->
      <div class="flex flex-wrap gap-2 wrap-normal whitespace-nowrap">
        <button mat-flat-button type="button" class="shrink-0 grow" [disabled]="!!store.actionBusy() || store.sending()" (click)="store.decide(action().actionId, 'confirm')">Confirmar acción</button>
        <button mat-stroked-button type="button" class="shrink-0 grow" [disabled]="!!store.actionBusy() || store.sending()" (click)="store.decide(action().actionId, 'reject')">Cancelar acción</button>
      </div>
    }
    @if (state() === 'UNKNOWN' && !store.actionBusy()) {
      <p class="m-0 text-sm text-kl-danger" role="alert">Resultado sin comprobar. No repitas la acción.</p>
      <button mat-stroked-button type="button" class="self-start" [disabled]="!!store.actionBusy()" (click)="store.recover(action().actionId)">Consultar resultado</button>
    }
    @if (destination(); as link) {
      <a class="inline-flex items-center gap-1.5 self-start font-bold text-kl-accent-link" [routerLink]="link.path">
        {{ link.label }}<app-icon name="arrow" [size]="16" />
      </a>
    }`,
})
export class AgentActionCard {
  protected readonly store = inject(AgentChatStore);
  readonly action = input.required<AgentAction>();

  protected readonly state = computed<State>(() =>
    this.store.actionBusy() === this.action().actionId ? 'EXECUTING' : this.store.actionState(this.action()));
  protected readonly status = computed(() => STATES[this.state()] ?? STATES.UNKNOWN);
  protected readonly kind = computed(() => KINDS[this.action().type] ?? OTHER);
  protected readonly summary = computed(() => readableSummary(this.action().summary));

  /** Only a pending proposal counts down; afterwards the status chip says it all. */
  protected readonly expiry = computed(() => {
    const left = this.store.timeLeft(this.action());
    if (this.state() !== 'PENDING' || !(left > 0)) return null;
    if (left >= 3_600_000) return `Vence en ${Math.floor(left / 3_600_000)} h`;
    if (left >= 60_000) return `Vence en ${Math.floor(left / 60_000)} min`;
    return `Vence en ${Math.ceil(left / 1000)} s`;
  });

  /** Where to see what was done. The group to join is the only one the proposal identifies. */
  protected readonly destination = computed(() => {
    if (this.state() !== 'EXECUTED') return null;
    const { type, summary } = this.action();
    if (type === 'JOIN_GROUP') {
      const id = /» \(#(\d+)\)/.exec(summary)?.[1];
      return id ? { path: `/grupos/${id}`, label: 'Ver el grupo' } : { path: '/grupos', label: 'Ir a Grupos' };
    }
    if (type === 'CREATE_GROUP') return { path: '/grupos', label: 'Ir a Grupos' };
    if (type === 'OFFICIAL_RESULT') return { path: '/coach/competencias', label: 'Ver resultados oficiales' };
    return null;
  });
}
