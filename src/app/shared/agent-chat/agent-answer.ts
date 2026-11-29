import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { parseAgentMarkdown } from '../../core/agent-markdown';
import { CopyButton } from './copy-button';

/** The text of an answer. Every piece is bound as text, so HTML written by the model is shown as it is. */
@Component({
  selector: 'app-agent-answer',
  imports: [NgTemplateOutlet, CopyButton],
  host: { class: 'flex min-w-0 flex-col gap-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #inline let-segments>
      @for (segment of segments; track $index) {
        @if (segment.code) {
          <code class="rounded bg-kl-inset px-1 py-0.5 font-mono text-[13px]" [class.font-bold]="segment.bold">{{ segment.text }}</code>
        } @else if (segment.bold) {
          <strong class="text-kl-heading">{{ segment.text }}</strong>
        } @else {
          <span class="whitespace-pre-wrap">{{ segment.text }}</span>
        }
      }
    </ng-template>

    @for (block of blocks(); track $index) {
      @switch (block.kind) {
        @case ('paragraph') {
          <p class="m-0">
            @for (line of block.lines; track $index) {
              @if (!$first) {
                <br />
              }
              <ng-container *ngTemplateOutlet="inline; context: { $implicit: line }" />
            }
          </p>
        }
        @case ('list') {
          @if (block.ordered) {
            <ol class="m-0 list-decimal pl-5" [attr.start]="block.start">
              @for (item of block.items; track $index) {
                <li><ng-container *ngTemplateOutlet="inline; context: { $implicit: item }" /></li>
              }
            </ol>
          } @else {
            <ul class="m-0 list-disc pl-5">
              @for (item of block.items; track $index) {
                <li><ng-container *ngTemplateOutlet="inline; context: { $implicit: item }" /></li>
              }
            </ul>
          }
        }
        @case ('code') {
          <div class="min-w-0 rounded-xl border border-solid border-kl-border-strong bg-kl-inset">
            <div class="flex flex-wrap items-center justify-between gap-2 pl-3">
              <span class="text-xs text-kl-muted">{{ block.language || 'Código' }}</span>
              <app-copy-button name="Copiar código" [text]="block.code" />
            </div>
            <pre class="m-0 max-h-80 overflow-auto px-3 pb-3 font-mono text-[13px] whitespace-pre" tabindex="0"><code>{{ block.code }}</code></pre>
          </div>
        }
      }
    }
  `,
})
export class AgentAnswer {
  readonly text = input.required<string>();
  protected readonly blocks = computed(() => parseAgentMarkdown(this.text()));
}
