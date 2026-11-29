import { Icon } from '../icon/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

/** Copies a text and says whether it worked: the clipboard is missing outside secure pages and can be denied. */
@Component({
  selector: 'app-copy-button',
  imports: [Icon, MatTooltipModule, MatButtonModule],
  host: { class: 'inline-flex flex-wrap items-center gap-1' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (compact()) {
      <button type="button" class="kl-icon-button" [attr.aria-label]="name()" [matTooltip]="result() === 'copied' ? 'Copiado' : label()" (click)="copy()">
        <app-icon [name]="result() === 'copied' ? 'check' : 'copy'" /><span class="sr-only">{{ label() }}</span>
      </button>
    } @else {
      <button mat-button type="button" [attr.aria-label]="name()" (click)="copy()">
        <app-icon [name]="result() === 'copied' ? 'check' : 'copy'" />{{ label() }}
      </button>
    }
    <span role="status" class="text-xs text-kl-muted">
      @if (result() === 'copied') {
        Copiado
      } @else if (result() === 'failed') {
        No se pudo copiar. Selecciona el texto y cópialo.
      }
    </span>`,
})
export class CopyButton {
  readonly text = input.required<string>();
  readonly name = input.required<string>();
  readonly label = input('Copiar');
  /** Icon only, with the label as tooltip. */
  readonly compact = input(false);
  protected readonly result = signal<'copied' | 'failed' | null>(null);

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.text());
      this.result.set('copied');
    } catch {
      this.result.set('failed');
    }
  }
}
