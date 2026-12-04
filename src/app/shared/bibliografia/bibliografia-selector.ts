import { Component, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { BibliographyApi, BibliographyDraft, LibraryMatch, LibrarySearch, bibliographyError } from '../../core/bibliography-api';
import { isWebLink, titleError, urlError } from './bibliografia-modelo';

let nextId = 0;

/**
 * Elegir un enlace: buscando en la biblioteca o escribiéndolo. Vive dentro de otros formularios, así que no usa
 * `<form>`. Emite el borrador válido; quien lo recibe llama a `reset()` cuando lo aceptó.
 */
@Component({
  selector: 'app-bibliografia-selector',
  imports: [ReactiveFormsModule],
  host: { class: 'block min-w-0' },
  template: `
    <div class="flex flex-col gap-3">
      <div>
        <label class="text-sm font-bold" [for]="id + '-q'">Buscar en la biblioteca</label>
        <div class="mt-1.5 flex flex-wrap gap-2">
          <input
            [id]="id + '-q'"
            type="search"
            maxlength="100"
            autocomplete="off"
            placeholder="Título o tema"
            [class]="field + ' flex-1 basis-40'"
            [formControl]="query"
            (keydown.enter)="$event.preventDefault(); search()"
          />
          <button type="button" [class]="button" [disabled]="searching()" (click)="search()">
            {{ searching() ? 'Buscando…' : 'Buscar' }}
          </button>
        </div>
      </div>

      @if (searchError(); as message) {
        <div role="alert" class="rounded-xl border border-solid border-amber-400/60 bg-amber-400/10 p-3 text-sm">
          <p class="m-0 mb-2 wrap-anywhere">{{ message }}</p>
          <button type="button" [class]="button" (click)="search()">Reintentar</button>
        </div>
      }

      @if (result(); as r) {
        @if (r.direct.length) {
          <ul class="m-0 flex list-none flex-col gap-2 p-0" aria-label="Coincidencias directas">
            @for (match of r.direct; track match.documentId) {
              <li class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-solid border-kl-border-strong p-3 text-sm">
                <span class="min-w-0 wrap-anywhere">
                  <strong class="block">{{ match.title }}</strong>
                  <span class="text-xs text-kl-muted">{{ match.topics.join(', ') }}</span>
                </span>
                <button type="button" [class]="button" [attr.aria-label]="'Seleccionar ' + match.title" (click)="choose(match)">Seleccionar</button>
              </li>
            }
          </ul>
        } @else if (r.related.length) {
          <p role="status" class="m-0 text-sm text-amber-300 wrap-anywhere">{{ r.message }}</p>
          <p class="m-0 text-xs font-bold">Sugerencias de temas relacionados</p>
          <ul class="m-0 flex list-none flex-col gap-2 p-0" aria-label="Sugerencias relacionadas">
            @for (match of r.related; track match.documentId) {
              <li class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-amber-400/60 p-3 text-sm">
                <span class="min-w-0 flex-1 basis-48 wrap-anywhere">
                  <strong class="block">{{ match.title }}</strong>
                  <span class="text-xs text-kl-muted">{{ match.reason }}</span>
                </span>
                <button type="button" [class]="button" [attr.aria-label]="'Seleccionar ' + match.title" (click)="choose(match)">Seleccionar</button>
              </li>
            }
          </ul>
        } @else {
          <div role="alert" class="rounded-xl border border-solid border-amber-400/60 bg-amber-400/10 p-3 text-sm">
            <p class="m-0 mb-2 wrap-anywhere">{{ r.message }}</p>
            <button type="button" [class]="button" (click)="retry()">Volver a intentar</button>
          </div>
        }
      }

      @if (documentId()) {
        <p role="status" class="m-0 text-xs text-kl-muted">
          Los libros de la biblioteca no se pueden descargar: pega el enlace al libro electrónico.
        </p>
      }
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block text-sm">
          Título
          <input type="text" autocomplete="off" [class]="field + ' mt-1.5 w-full'" [formControl]="title" (keydown.enter)="$event.preventDefault(); submit()" />
        </label>
        <label class="block text-sm">
          Enlace
          <input #link type="url" autocomplete="off" placeholder="https://…" [class]="field + ' mt-1.5 w-full'" [formControl]="url" (keydown.enter)="$event.preventDefault(); submit()" />
        </label>
      </div>
      @for (message of errors(); track message) {
        <p role="alert" class="m-0 text-xs text-kl-danger">{{ message }}</p>
      }
      <div>
        <button type="button" [class]="button" [disabled]="busy()" (click)="submit()">
          {{ busy() ? 'Agregando…' : 'Agregar enlace' }}
        </button>
      </div>
    </div>
  `,
})
export class BibliografiaSelector {
  private readonly api = inject(BibliographyApi);

  /** Problema del catálogo del reto: orienta las sugerencias de la búsqueda. */
  readonly problemId = input<number | null>(null);
  readonly busy = input(false);
  readonly add = output<BibliographyDraft>();

  protected readonly id = `bibliografia-${nextId++}`;
  protected readonly field =
    'h-10 min-w-0 rounded-xl border border-solid border-kl-border-strong bg-white/4 px-3 text-sm text-kl-heading outline-none focus:border-kl-accent-text';
  protected readonly button =
    'cursor-pointer rounded-full border border-solid border-kl-border-strong bg-transparent px-4 py-2 text-[13px] text-kl-heading hover:border-kl-accent-text disabled:cursor-not-allowed disabled:opacity-50';

  protected readonly query = new FormControl('', { nonNullable: true });
  protected readonly title = new FormControl('', { nonNullable: true });
  protected readonly url = new FormControl('', { nonNullable: true });
  protected readonly documentId = signal<string | null>(null);
  protected readonly searching = signal(false);
  protected readonly searchError = signal('');
  protected readonly result = signal<LibrarySearch | null>(null);
  protected readonly errors = signal<string[]>([]);
  private readonly link = viewChild<ElementRef<HTMLInputElement>>('link');
  private request = 0;

  protected search(): void {
    const query = this.query.value.trim();
    const current = ++this.request;
    this.result.set(null);
    if (query.length < 2) {
      this.searching.set(false);
      this.searchError.set('Escribe al menos 2 caracteres para buscar.');
      return;
    }
    this.searchError.set('');
    this.searching.set(true);
    this.api.search(query, this.problemId()).subscribe({
      next: (result) => {
        if (current !== this.request) return;
        this.searching.set(false);
        this.result.set(result);
      },
      error: (error: unknown) => {
        if (current !== this.request) return;
        this.searching.set(false);
        this.searchError.set(`La búsqueda no pudo completarse. ${bibliographyError(error)}`);
      },
    });
  }

  /** Clears a search without results so another name can be typed. */
  protected retry(): void {
    this.result.set(null);
    this.query.setValue('');
    document.getElementById(`${this.id}-q`)?.focus();
  }

  protected choose(match: LibraryMatch): void {
    this.documentId.set(match.documentId);
    this.title.setValue(match.title.slice(0, 200));
    this.errors.set([]);
    this.result.set(null);
    this.link()?.nativeElement.focus();
  }

  protected submit(): void {
    if (this.busy()) return;
    const title = this.title.value.trim();
    const url = this.url.value.trim();
    this.errors.set([titleError(title), urlError(url)].filter(Boolean));
    if (!titleError(title) && isWebLink(url)) this.add.emit({ title, url, documentId: this.documentId() });
  }

  reset(): void {
    this.request++;
    this.query.setValue('');
    this.title.setValue('');
    this.url.setValue('');
    this.documentId.set(null);
    this.result.set(null);
    this.searching.set(false);
    this.searchError.set('');
    this.errors.set([]);
  }
}
