import { Component, input, model, signal } from '@angular/core';
import { BibliographyDraft } from '../../core/bibliography-api';
import { BibliografiaEnlaces } from './bibliografia-enlaces';
import { BibliografiaSelector } from './bibliografia-selector';

/** "Agregar bibliografía adicional" de un problema que todavía no está asignado: los enlaces se guardan al asignarlo. */
@Component({
  selector: 'app-bibliografia-borrador',
  imports: [BibliografiaEnlaces, BibliografiaSelector],
  host: { class: 'block min-w-0' },
  template: `
    <div class="rounded-xl border border-solid border-kl-border bg-white/3 p-3">
      <button
        type="button"
        class="flex w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-0 text-left text-sm text-kl-heading"
        [attr.aria-expanded]="open()"
        (click)="open.set(!open())"
      >
        <span class="min-w-0 wrap-anywhere">
          <strong>Agregar bibliografía adicional</strong>
          @if (problemTitle()) {
            <span class="text-kl-muted"> · {{ problemTitle() }}</span>
          }
        </span>
        <span class="shrink-0 text-xs text-kl-muted">{{ drafts().length }} {{ drafts().length === 1 ? 'enlace' : 'enlaces' }}</span>
      </button>
      @if (drafts().length) {
        <app-bibliografia-enlaces class="mt-3" [entries]="drafts()" [removable]="true" (remove)="remove($event)" />
      }
      @if (open()) {
        <app-bibliografia-selector #selector class="mt-3" [problemId]="problemId()" (add)="add($event, selector)" />
        @if (duplicate()) {
          <p role="alert" class="mt-2 mb-0 text-xs text-kl-danger">Ese enlace ya está en la lista.</p>
        }
        <p class="mt-2 mb-0 text-xs text-kl-muted">Los enlaces se guardan cuando se asigna el problema.</p>
      }
    </div>
  `,
})
export class BibliografiaBorrador {
  readonly problemId = input.required<number>();
  readonly problemTitle = input('');
  readonly drafts = model<BibliographyDraft[]>([]);

  protected readonly open = signal(false);
  protected readonly duplicate = signal(false);

  protected add(draft: BibliographyDraft, selector: BibliografiaSelector): void {
    this.duplicate.set(this.drafts().some((entry) => entry.url === draft.url));
    if (this.duplicate()) return;
    this.drafts.set([...this.drafts(), draft]);
    selector.reset();
  }

  protected remove(index: number): void {
    this.drafts.set(this.drafts().filter((_, i) => i !== index));
  }
}
