import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, ViewEncapsulation } from '@angular/core';
import { CODE_ARTIFACT_LINES } from '../../core/agent-artifacts';
import { MarkdownBlock, parseAgentMarkdown } from '../../core/agent-markdown';
import { Icon } from '../icon/icon';
import { CopyButton } from './copy-button';

/** The text of an answer. Every piece is bound as text, so HTML written by the model is shown as it is. */
@Component({
  selector: 'app-agent-answer',
  imports: [NgTemplateOutlet, CopyButton, Icon],
  host: { class: 'kl-md' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Global class names, shipped with this lazily loaded component to keep the initial bundle small.
  styleUrl: './agent-answer.css',
  encapsulation: ViewEncapsulation.None,
  template: `
    <ng-template #inline let-segments>
      @for (segment of segments; track $index) {
        @if (segment.href) {
          <a [href]="segment.href" [title]="segment.href" target="_blank" rel="noopener noreferrer" [class.font-bold]="segment.bold">{{ segment.text }}</a>
        } @else if (segment.code) {
          <code [class.font-bold]="segment.bold">{{ segment.text }}</code>
        } @else if (segment.bold) {
          <strong [class.italic]="segment.italic">{{ segment.text }}</strong>
        } @else if (segment.italic) {
          <em>{{ segment.text }}</em>
        } @else {
          <span class="whitespace-pre-wrap">{{ segment.text }}</span>
        }
      }
    </ng-template>
    <ng-template #lines let-rows>
      @for (line of rows; track $index) {
        @if (!$first) {
          <br />
        }
        <ng-container *ngTemplateOutlet="inline; context: { $implicit: line }" />
      }
    </ng-template>

    @for (block of blocks(); track $index) {
      @switch (block.kind) {
        @case ('heading') {
          @if (block.level <= 2) {
            <h3><ng-container *ngTemplateOutlet="inline; context: { $implicit: block.content }" /></h3>
          } @else {
            <h4><ng-container *ngTemplateOutlet="inline; context: { $implicit: block.content }" /></h4>
          }
        }
        @case ('paragraph') {
          <p><ng-container *ngTemplateOutlet="lines; context: { $implicit: block.lines }" /></p>
        }
        @case ('quote') {
          <blockquote><ng-container *ngTemplateOutlet="lines; context: { $implicit: block.lines }" /></blockquote>
        }
        @case ('rule') {
          <hr />
        }
        @case ('list') {
          @if (block.ordered) {
            <ol [attr.start]="block.start">
              @for (item of block.items; track $index) {
                <li><ng-container *ngTemplateOutlet="inline; context: { $implicit: item }" /></li>
              }
            </ol>
          } @else {
            <ul>
              @for (item of block.items; track $index) {
                <li><ng-container *ngTemplateOutlet="inline; context: { $implicit: item }" /></li>
              }
            </ul>
          }
        }
        @case ('table') {
          <div class="kl-md-table" tabindex="0" role="region" aria-label="Tabla">
            <table>
              <thead>
                <tr>
                  @for (cell of block.header; track $index) {
                    <th scope="col"><ng-container *ngTemplateOutlet="inline; context: { $implicit: cell }" /></th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (row of block.rows; track $index) {
                  <tr>
                    @for (cell of row; track $index) {
                      <td><ng-container *ngTemplateOutlet="inline; context: { $implicit: cell }" /></td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @case ('code') {
          <div class="kl-md-code">
            <div class="kl-md-code-head">
              <span class="flex items-center gap-1.5"><app-icon name="code" [size]="14" />{{ block.language || 'Código' }}</span>
              <span class="flex items-center gap-1">
                @if (openable() && long(block)) {
                  <button type="button" class="kl-icon-button" aria-label="Abrir código en el panel" title="Abrir en el panel" (click)="openCode.emit(codeIndex(block))">
                    <app-icon name="expand" [size]="16" />
                  </button>
                }
                <app-copy-button name="Copiar código" [text]="block.code" />
              </span>
            </div>
            <pre class="kl-md-pre m-0 max-h-80 overflow-auto whitespace-pre" tabindex="0"><code>{{ block.code }}</code></pre>
          </div>
        }
      }
    }
  `,
})
export class AgentAnswer {
  readonly text = input.required<string>();
  /** Long code can also be opened beside the conversation. */
  readonly openable = input(false);
  readonly openCode = output<number>();
  protected readonly blocks = computed(() => parseAgentMarkdown(this.text()));

  protected long(block: MarkdownBlock): boolean {
    return block.kind === 'code' && block.code.split('\n').length >= CODE_ARTIFACT_LINES;
  }

  protected codeIndex(block: MarkdownBlock): number {
    return this.blocks().filter((item) => item.kind === 'code').indexOf(block as never);
  }
}
