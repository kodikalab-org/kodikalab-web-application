import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { BibliographyApi, BibliographyDraft, BibliographyEntry, bibliographyError } from '../../core/bibliography-api';
import { BibliografiaEnlaces } from './bibliografia-enlaces';
import { BibliografiaSelector } from './bibliografia-selector';

/** Bibliografía de un problema asignado. Quien puede editar (el coach responsable) agrega y quita enlaces. */
@Component({
  selector: 'app-bibliografia-asignada',
  imports: [BibliografiaEnlaces, BibliografiaSelector],
  host: { class: 'block min-w-0' },
  template: `
    <section aria-label="Bibliografía">
      <h2 class="m-0 mb-2 font-display text-base font-bold">Bibliografía</h2>
      @if (loading()) {
        <p role="status" class="m-0 text-sm text-kl-muted">Cargando la bibliografía…</p>
      } @else if (loadError()) {
        <div role="alert" class="text-sm">
          <span class="mr-3 text-kl-danger">{{ loadError() }}</span>
          <button type="button" class="cursor-pointer border-0 bg-transparent p-0 text-kl-accent-link underline" (click)="load()">Reintentar</button>
        </div>
      } @else {
        @if (entries().length) {
          <app-bibliografia-enlaces [entries]="entries()" [removable]="canEdit()" [busy]="saving()" (remove)="remove($event)" />
        } @else {
          <p class="m-0 text-sm text-kl-muted">Este problema todavía no tiene bibliografía.</p>
        }
        @if (actionError()) {
          <p role="alert" class="mt-2 mb-0 text-xs text-kl-danger">{{ actionError() }}</p>
        }
        @if (canEdit()) {
          <button
            type="button"
            class="mt-3 cursor-pointer border-0 bg-transparent p-0 text-sm text-kl-accent-link underline"
            [attr.aria-expanded]="open()"
            (click)="open.set(!open())"
          >
            Agregar bibliografía adicional
          </button>
          @if (open()) {
            <app-bibliografia-selector #selector class="mt-3" [problemId]="problemId()" [busy]="saving()" (add)="add($event, selector)" />
          }
        }
      }
    </section>
  `,
})
export class BibliografiaAsignada {
  private readonly api = inject(BibliographyApi);

  readonly competitionProblemId = input.required<number>();
  readonly problemId = input<number | null>(null);

  protected readonly entries = signal<BibliographyEntry[]>([]);
  protected readonly canEdit = signal(false);
  protected readonly loading = signal(true);
  protected readonly loadError = signal('');
  protected readonly actionError = signal('');
  protected readonly saving = signal(false);
  protected readonly open = signal(false);
  private request = 0;

  constructor() {
    effect(() => {
      this.competitionProblemId();
      untracked(() => {
        this.open.set(false);
        this.saving.set(false);
        this.load();
      });
    });
  }

  protected load(): void {
    const current = ++this.request;
    this.loading.set(true);
    this.loadError.set('');
    this.actionError.set('');
    this.api.forAssignment(this.competitionProblemId()).subscribe({
      next: (body) => {
        if (current !== this.request) return;
        this.entries.set(body.entries ?? []);
        this.canEdit.set(body.canEdit === true);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        if (current !== this.request) return;
        this.loading.set(false);
        this.loadError.set(`No se pudo cargar la bibliografía. ${bibliographyError(error)}`);
      },
    });
  }

  protected add(draft: BibliographyDraft, selector: BibliografiaSelector): void {
    const current = this.request;
    this.saving.set(true);
    this.actionError.set('');
    this.api.add(this.competitionProblemId(), draft).subscribe({
      next: (entry) => {
        if (current !== this.request) return;
        this.saving.set(false);
        this.entries.update((list) => [...list, entry]);
        selector.reset();
      },
      error: (error: unknown) => {
        if (current !== this.request) return;
        this.saving.set(false);
        this.actionError.set(bibliographyError(error));
      },
    });
  }

  protected remove(index: number): void {
    const entry = this.entries()[index];
    const current = this.request;
    this.saving.set(true);
    this.actionError.set('');
    this.api.remove(this.competitionProblemId(), entry.id).subscribe({
      next: () => {
        if (current !== this.request) return;
        this.saving.set(false);
        this.entries.update((list) => list.filter((item) => item.id !== entry.id));
      },
      error: (error: unknown) => {
        if (current !== this.request) return;
        this.saving.set(false);
        this.actionError.set(bibliographyError(error));
      },
    });
  }
}
