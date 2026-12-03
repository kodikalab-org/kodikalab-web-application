import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { DIFICULTADES, KnowledgeApi, KnowledgeDocument, etiquetaDificultad, knowledgeError } from '../../core/knowledge-api';
import { Icon } from '../../shared/icon/icon';
import { Loader } from '../../shared/loader/loader';
import { plural } from '../../shared/plural';
import { ConfirmarAccion } from '../grupos/confirmar-accion';
import { TEMAS_SUGERIDOS } from './temas';

const MAX_BYTES = 20 * 1024 * 1024;

/** Panel del coach en Recursos: subir un PDF con sus temas y dificultad, y gestionar «Mis recursos». */
@Component({
  selector: 'app-recursos-coach',
  imports: [FormsModule, Icon, Loader, MatButtonModule, ConfirmarAccion],
  template: `
    <aside class="flex min-w-0 flex-col gap-6">
      <section class="rounded-2xl border border-solid border-[var(--kl-line)] bg-linear-to-b from-[var(--kl-card-from)]/60 to-[var(--kl-card-to)]/80 p-5" aria-label="Agregar recurso">
        <h2 class="mt-0 mb-1 font-display text-lg">Agregar recurso</h2>
        <p class="mt-0 mb-4 text-xs text-kl-muted">PDF de hasta 20 MB. Lo verán todos los usuarios.</p>
        <form class="flex flex-col gap-3" (ngSubmit)="subir()">
          <label class="flex flex-col gap-1 text-xs text-kl-muted">Archivo PDF
            <input class="text-sm text-kl-text" type="file" accept="application/pdf,.pdf" name="archivo" (change)="elegirArchivo($event)" />
          </label>
          <label class="flex flex-col gap-1 text-xs text-kl-muted">Título
            <input class="rounded-lg border border-solid border-kl-border-strong bg-transparent px-3 py-2 text-sm text-kl-text pointer-coarse:text-base" type="text" name="titulo" [(ngModel)]="titulo" maxlength="200" />
          </label>
          <label class="flex flex-col gap-1 text-xs text-kl-muted">Dificultad
            <select class="rounded-lg border border-solid border-kl-border-strong bg-kl-surface px-3 py-2 text-sm text-kl-text pointer-coarse:text-base" name="dificultad" [(ngModel)]="dificultad">
              @for (d of dificultades; track d.valor) {
                <option [value]="d.valor">{{ d.etiqueta }}</option>
              }
            </select>
          </label>
          <fieldset class="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
            <legend class="mb-1 p-0 text-xs text-kl-muted">Temas</legend>
            <div class="flex flex-wrap gap-1.5">
              @for (t of sugeridos; track t) {
                <button type="button" class="cursor-pointer rounded-full border border-solid px-2.5 py-0.5 text-[11px]"
                  [class]="temas().includes(t) ? 'border-kl-accent bg-kl-accent/20 text-kl-accent-text' : 'border-kl-border-strong bg-white/3 text-kl-body'"
                  [attr.aria-pressed]="temas().includes(t)" (click)="alternarTema(t)">{{ t }}</button>
              }
            </div>
            <div class="flex gap-2">
              <input class="min-w-0 flex-1 rounded-lg border border-solid border-kl-border-strong bg-transparent px-3 py-2 text-sm text-kl-text pointer-coarse:text-base" type="text" name="otroTema" aria-label="Otro tema" placeholder="Otro tema" [(ngModel)]="otroTema" (keydown.enter)="agregarOtro($event)" />
              <button mat-stroked-button type="button" (click)="agregarOtro()">Agregar</button>
            </div>
          </fieldset>
          @if (errorFormulario()) {
            <p role="alert" class="m-0 rounded-xl border border-solid border-kl-danger bg-kl-danger/10 p-3 text-sm">{{ errorFormulario() }}</p>
          }
          @if (aviso()) {
            <p role="status" class="m-0 rounded-xl border border-solid border-green-400 bg-green-400/10 p-3 text-sm text-green-300">{{ aviso() }}</p>
          }
          <button mat-flat-button type="submit" [disabled]="subiendo()"><app-icon name="plus" />{{ subiendo() ? 'Subiendo…' : 'Agregar recurso' }}</button>
        </form>
      </section>

      <section class="rounded-2xl border border-solid border-[var(--kl-line)] bg-linear-to-b from-[var(--kl-card-from)]/60 to-[var(--kl-card-to)]/80 p-5" aria-label="Mis recursos">
        <h2 class="mt-0 mb-3 font-display text-lg">Mis recursos</h2>
        @if (cargando()) {
          <app-loader label="Cargando tus recursos…" [rows]="2" />
        } @else if (errorLista()) {
          <div role="alert" class="rounded-xl border border-solid border-kl-danger bg-kl-danger/10 p-3 text-sm">
            <p class="mt-0 mb-3">{{ errorLista() }}</p>
            <button mat-stroked-button type="button" (click)="cargar()"><app-icon name="retry" />Reintentar</button>
          </div>
        } @else if (documentos().length === 0) {
          <p class="m-0 text-sm text-kl-muted">Todavía no subiste recursos.</p>
        } @else {
          <ul class="m-0 flex list-none flex-col gap-2 p-0">
            @for (d of documentos(); track d.documentId) {
              <li class="flex flex-wrap items-start justify-between gap-3 border-0 border-t border-solid border-[var(--kl-divider)] pt-2 text-sm">
                <div class="min-w-0 flex-1 basis-40 wrap-anywhere">
                  <p class="m-0 font-semibold text-kl-heading">{{ d.title }}</p>
                  <p class="m-0 text-xs text-kl-muted">{{ etiquetaDificultad(d.difficulty) }} · {{ d.topics.join(', ') || 'Sin temas' }}@if (d.chunks !== null) { · {{ plural(d.chunks, 'fragmento') }} }</p>
                </div>
                @if (d.ownedByMe) {
                  <button mat-stroked-button type="button" class="shrink-0" [attr.aria-label]="'Eliminar ' + d.title" (click)="porEliminar.set(d)"><app-icon name="trash" />Eliminar</button>
                }
              </li>
            }
          </ul>
          @if (errorEliminar() && !porEliminar()) {
            <p role="alert" class="mt-3 mb-0 rounded-xl border border-solid border-kl-danger bg-kl-danger/10 p-3 text-sm">{{ errorEliminar() }}</p>
          }
        }
      </section>
    </aside>

    @if (porEliminar(); as doc) {
      <app-confirmar-accion
        titulo="¿Eliminar este recurso?"
        [mensaje]="'«' + doc.title + '» dejará de aparecer en las búsquedas de todos los usuarios.'"
        confirmarTexto="Eliminar"
        ocupadoTexto="Eliminando…"
        [peligro]="true"
        [ocupado]="eliminando()"
        [error]="errorEliminar()"
        (confirmar)="eliminar(doc)"
        (cancelar)="cancelarEliminar()"
      />
    }
  `,
})
export class RecursosCoach {
  private readonly api = inject(KnowledgeApi);

  protected readonly dificultades = DIFICULTADES;
  protected readonly sugeridos = TEMAS_SUGERIDOS;
  protected readonly etiquetaDificultad = etiquetaDificultad;
  protected readonly plural = plural;

  protected titulo = '';
  protected dificultad = 'INTERMEDIO';
  protected otroTema = '';
  private archivo: File | null = null;
  protected readonly temas = signal<string[]>([]);
  protected readonly subiendo = signal(false);
  protected readonly errorFormulario = signal('');
  protected readonly aviso = signal('');

  protected readonly documentos = signal<KnowledgeDocument[]>([]);
  protected readonly cargando = signal(true);
  protected readonly errorLista = signal('');
  protected readonly porEliminar = signal<KnowledgeDocument | null>(null);
  protected readonly eliminando = signal(false);
  protected readonly errorEliminar = signal('');

  constructor() {
    this.cargar();
  }

  protected cargar(): void {
    this.cargando.set(true);
    this.errorLista.set('');
    this.api.documents().subscribe({
      next: (docs) => {
        this.documentos.set(docs);
        this.cargando.set(false);
      },
      error: (fallo: unknown) => {
        this.errorLista.set(knowledgeError(fallo).message);
        this.cargando.set(false);
      },
    });
  }

  protected elegirArchivo(evento: Event): void {
    this.archivo = (evento.target as HTMLInputElement).files?.[0] ?? null;
  }

  protected alternarTema(tema: string): void {
    this.temas.update((lista) => (lista.includes(tema) ? lista.filter((t) => t !== tema) : [...lista, tema]));
  }

  protected agregarOtro(evento?: Event): void {
    evento?.preventDefault();
    const tema = this.otroTema.trim();
    if (tema && !this.temas().some((t) => t.toLowerCase() === tema.toLowerCase())) this.temas.update((lista) => [...lista, tema]);
    this.otroTema = '';
  }

  protected subir(): void {
    if (this.subiendo()) return;
    this.aviso.set('');
    const titulo = this.titulo.trim();
    const archivo = this.archivo;
    if (!archivo || !(archivo.type === 'application/pdf' || archivo.name.toLowerCase().endsWith('.pdf'))) {
      this.errorFormulario.set('Elige un archivo PDF.');
      return;
    }
    if (archivo.size > MAX_BYTES) {
      this.errorFormulario.set('El archivo supera el tamaño máximo de 20 MB.');
      return;
    }
    if (!titulo) {
      this.errorFormulario.set('Escribe un título para el recurso.');
      return;
    }
    if (this.temas().length === 0) {
      this.errorFormulario.set('Elige al menos un tema.');
      return;
    }
    this.errorFormulario.set('');
    this.subiendo.set(true);
    this.api.upload({ file: archivo, title: titulo, topics: this.temas(), difficulty: this.dificultad }).subscribe({
      next: () => {
        this.subiendo.set(false);
        this.aviso.set(`«${titulo}» se agregó al catálogo.`);
        this.titulo = '';
        this.archivo = null;
        this.temas.set([]);
        this.cargar();
      },
      error: (fallo: unknown) => {
        this.subiendo.set(false);
        this.errorFormulario.set(knowledgeError(fallo, 'subida').message);
      },
    });
  }

  protected cancelarEliminar(): void {
    this.porEliminar.set(null);
    this.errorEliminar.set('');
  }

  protected eliminar(doc: KnowledgeDocument): void {
    if (this.eliminando()) return;
    this.eliminando.set(true);
    this.errorEliminar.set('');
    this.api.remove(doc.documentId).subscribe({
      next: () => {
        this.eliminando.set(false);
        this.porEliminar.set(null);
        this.documentos.update((lista) => lista.filter((d) => d.documentId !== doc.documentId));
      },
      error: (fallo: unknown) => {
        this.eliminando.set(false);
        this.errorEliminar.set(knowledgeError(fallo).message);
      },
    });
  }
}
