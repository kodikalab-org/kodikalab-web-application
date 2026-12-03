import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AgentChart } from '../../core/agent-api';

interface Bar { label: string; value: number | null; width: number; }

/** Chart sent by the server. `data-agent-chart` lets the assistant scroll back to the last one. */
@Component({
  selector: 'app-agent-chart',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<figure class="kl-artifact-block m-0" [attr.data-agent-chart]="mark() ? '' : null">
    <figcaption class="mb-2 font-bold text-kl-heading">{{ chart().title }}</figcaption>
    @if (!chart().labels.length) {
      <p class="m-0 text-xs text-kl-muted">Sin datos para mostrar.</p>
    }
    <ul class="m-0 flex list-none flex-col gap-3 p-0">
      @for (bar of bars(); track $index) {
        <li>
          <div class="flex items-baseline justify-between gap-2">
            <span class="min-w-0">{{ bar.label }}</span>
            <span class="shrink-0 font-bold text-kl-heading tabular-nums">{{ bar.value === null ? 'Sin dato' : bar.value + chart().unit }}</span>
          </div>
          <div class="mt-1 h-2 rounded-full bg-kl-border-strong" aria-hidden="true">
            <div class="kl-bar kl-agent-bar h-2 rounded-full bg-kl-accent" [style.width.%]="bar.width"></div>
          </div>
        </li>
      }
    </ul>
  </figure>`,
})
export class AgentChartView {
  readonly chart = input.required<AgentChart>();
  /** Whether "show the last chart" may scroll to this one. */
  readonly mark = input(true);

  protected readonly bars = computed<Bar[]>(() => {
    const chart = this.chart();
    const values = chart.labels.map((_, index) => {
      const value = chart.values?.[index];
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    });
    const top = chart.unit === '%' ? 100 : Math.max(...values.map((value) => value ?? 0), 1);
    // The figure is printed as sent; only the bar is clamped, since an invalid CSS width would fill the track.
    return chart.labels.map((label, index) => ({
      label, value: values[index], width: Math.min(100, Math.max(0, ((values[index] ?? 0) / top) * 100)),
    }));
  });
}
