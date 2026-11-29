import { ChangeDetectionStrategy, Component, input, output, ViewEncapsulation } from '@angular/core';
import { Artifact } from '../../core/agent-artifacts';
import { Icon, IconName } from '../icon/icon';

export const ARTIFACT_ICONS: Record<Artifact['kind'], IconName> = { chart: 'chart', problems: 'list', code: 'code' };

/** The compact version of an artifact inside the conversation; it opens the side panel. */
@Component({
  selector: 'app-agent-artifact-card',
  imports: [Icon],
  host: { class: 'block min-w-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Global class names, shipped with this lazily loaded component to keep the initial bundle small.
  styleUrl: './agent-artifact-card.css',
  encapsulation: ViewEncapsulation.None,
  template: `<button
    type="button"
    class="kl-artifact-card"
    [attr.data-artifact-card]="artifact().kind"
    [attr.data-agent-chart]="artifact().kind === 'chart' ? '' : null"
    [attr.aria-expanded]="open()"
    (click)="chosen.emit($event.currentTarget)"
  >
    <span class="kl-artifact-icon"><app-icon [name]="icon()" [size]="20" /></span>
    <span class="flex min-w-0 flex-1 flex-col">
      <strong class="truncate text-sm text-kl-heading">{{ artifact().title }}</strong>
      <span class="text-xs text-kl-muted">{{ artifact().subtitle }} · {{ open() ? 'Abierto' : 'Abrir en el panel' }}</span>
    </span>
    <app-icon name="arrow" class="text-kl-accent-text" />
  </button>`,
})
export class AgentArtifactCard {
  readonly artifact = input.required<Artifact>();
  readonly open = input(false);
  /** Sends the button, so the focus can return to it when the panel closes. */
  readonly chosen = output<EventTarget | null>();

  protected icon(): IconName {
    return ARTIFACT_ICONS[this.artifact().kind];
  }
}
