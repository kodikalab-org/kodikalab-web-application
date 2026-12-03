import { ChangeDetectionStrategy, Component, ElementRef, computed, input, output, viewChild, ViewEncapsulation } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Artifact } from '../../core/agent-artifacts';
import { AgentChatMessage } from '../../core/agent-chat-store';
import { Icon } from '../icon/icon';
import { ARTIFACT_ICONS } from './agent-artifact-card';
import { AgentChartView } from './agent-chart';
import { AgentProblems } from './agent-problems';
import { CopyButton } from './copy-button';

/** One answer's artifacts beside the conversation, one at a time. On small screens it covers the page. */
@Component({
  selector: 'app-agent-artifact-panel',
  imports: [Icon, MatTooltipModule, AgentChartView, AgentProblems, CopyButton],
  host: {
    'data-artifact-panel': '',
    class: 'kl-artifact-panel fixed inset-0 z-50 flex min-h-0 min-w-0 flex-col lg:static lg:z-auto lg:w-[48%] lg:max-w-3xl lg:shrink-0 lg:rounded-3xl',
    role: 'complementary',
    'aria-label': 'Panel de resultados',
    '(keydown.escape)': 'closed.emit()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Global class names, shipped with this lazily loaded component to keep the initial bundle small.
  styleUrl: './agent-artifact-panel.css',
  encapsulation: ViewEncapsulation.None,
  template: `
    <header class="flex shrink-0 items-center gap-3 border-0 border-b border-solid border-kl-border px-4 py-3">
      <span class="kl-artifact-icon"><app-icon [name]="icons[current().kind]" [size]="20" /></span>
      <div class="flex min-w-0 flex-1 flex-col">
        <h2 class="m-0 truncate font-display text-base font-bold text-kl-heading">{{ current().title }}</h2>
        <span class="text-xs text-kl-muted">{{ current().subtitle }}</span>
      </div>
      <app-copy-button [compact]="true" label="Copiar" [name]="'Copiar ' + current().title" [text]="copyText()" />
      <button #closeButton type="button" class="kl-icon-button" aria-label="Cerrar panel" matTooltip="Cerrar panel" (click)="closed.emit()">
        <app-icon name="close" />
      </button>
    </header>
    @if (artifacts().length > 1) {
      <div class="flex shrink-0 flex-wrap gap-1.5 border-0 border-b border-solid border-kl-border px-4 py-2" role="tablist" aria-label="Resultados de la respuesta">
        @for (artifact of artifacts(); track artifact.key) {
          <button type="button" role="tab" class="kl-artifact-tab" [attr.aria-selected]="artifact.key === current().key" (click)="selected.emit(artifact.key)">
            <app-icon [name]="icons[artifact.kind]" [size]="16" />{{ artifact.title }}
          </button>
        }
      </div>
    }
    <div class="min-h-0 flex-1 overflow-y-auto p-4 text-sm text-kl-body" role="tabpanel" tabindex="0">
      @switch (current().kind) {
        @case ('chart') {
          <app-agent-chart class="text-[15px]" [chart]="message().response!.chart!" [mark]="false" />
        }
        @case ('problems') {
          <app-agent-problems [problems]="message().response!.problems!" [messageId]="message().id" [coach]="coach()" />
        }
        @case ('code') {
          <pre class="kl-md-pre m-0 whitespace-pre" tabindex="0"><code>{{ current().code }}</code></pre>
        }
      }
    </div>
  `,
})
export class AgentArtifactPanel {
  readonly message = input.required<AgentChatMessage>();
  readonly artifacts = input.required<Artifact[]>();
  readonly current = input.required<Artifact>();
  readonly coach = input.required<boolean>();
  readonly selected = output<string>();
  readonly closed = output<void>();

  protected readonly icons = ARTIFACT_ICONS;
  private readonly closeButton = viewChild<ElementRef<HTMLButtonElement>>('closeButton');

  protected readonly copyText = computed(() => {
    const current = this.current();
    const response = this.message().response;
    if (current.kind === 'code') return current.code!;
    if (current.kind === 'chart') {
      const chart = response!.chart!;
      return chart.labels.map((label, index) => `${label}: ${chart.values?.[index] ?? 'Sin dato'}${chart.unit}`).join('\n');
    }
    return response!.problems!.map((problem) => [problem.title, problem.url].filter(Boolean).join(' - ')).join('\n');
  });

  focus(): void {
    this.closeButton()?.nativeElement.focus();
  }
}
