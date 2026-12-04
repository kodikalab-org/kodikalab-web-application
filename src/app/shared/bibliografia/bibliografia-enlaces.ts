import { Component, input, output } from '@angular/core';
import { BibliographyDraft } from '../../core/bibliography-api';
import { isWebLink } from './bibliografia-modelo';

/** Lista de enlaces de bibliografía; se abren en otra pestaña. Con `removable` cada uno se puede quitar. */
@Component({
  selector: 'app-bibliografia-enlaces',
  host: { class: 'block min-w-0' },
  template: `
    <ul class="m-0 flex list-none flex-col gap-1.5 p-0" [attr.aria-label]="label()">
      @for (entry of entries(); track $index) {
        <li class="flex items-start justify-between gap-3 text-sm">
          @if (safe(entry.url)) {
            <a
              class="min-w-0 text-kl-accent-link underline wrap-anywhere"
              [href]="entry.url"
              target="_blank"
              rel="noopener noreferrer"
              >{{ entry.title }}<span class="sr-only"> (se abre en una pestaña nueva)</span></a
            >
          } @else {
            <span class="min-w-0 wrap-anywhere">{{ entry.title }}</span>
          }
          @if (removable()) {
            <button
              type="button"
              class="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-xs text-kl-danger disabled:opacity-50"
              [disabled]="busy()"
              [attr.aria-label]="'Quitar ' + entry.title"
              (click)="remove.emit($index)"
            >
              Quitar
            </button>
          }
        </li>
      }
    </ul>
  `,
})
export class BibliografiaEnlaces {
  readonly entries = input.required<readonly BibliographyDraft[]>();
  readonly removable = input(false);
  readonly busy = input(false);
  readonly label = input('Bibliografía');
  /** Posición de la entrada a quitar. */
  readonly remove = output<number>();

  protected readonly safe = isWebLink;
}
