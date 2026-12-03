import { Component, effect, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { KnowledgeApi, ProblemResources, etiquetaDificultad, knowledgeError } from '../../../../../core/knowledge-api';
import { Icon } from '../../../../../shared/icon/icon';
import { Loader } from '../../../../../shared/loader/loader';

/**
 * US-19: recursos académicos del problema. Se consultan al pedirlos (no al abrir la página) y nunca se
 * muestran resultados cuando el catálogo o el contexto no están disponibles.
 */
@Component({
  selector: 'app-recursos-relacionados',
  imports: [Icon, Loader, MatButtonModule, NgTemplateOutlet],
  template: `
    <section class="mt-6 rounded-2xl border border-solid border-[var(--kl-line)] bg-linear-to-b from-[var(--kl-card-from)]/60 to-[var(--kl-card-to)]/80 p-5" aria-label="Recursos relacionados">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="m-0 font-display text-lg">Recursos relacionados</h2>
          <p class="m-0 mt-1 text-xs text-kl-muted">Material de apoyo según el tema y la dificultad del problema.</p>
        </div>
        @if (!solicitado()) {
          <button mat-stroked-button type="button" (click)="buscar()"><app-icon name="search" />Buscar recursos relacionados</button>
        }
      </div>

      @if (cargando()) {
        <app-loader label="Buscando recursos…" [rows]="2" class="mt-4" />
      } @else if (error(); as mensaje) {
        <div role="alert" class="mt-4 rounded-xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
          <strong class="block">No pudimos completar la búsqueda</strong>
          <p class="mt-1 mb-3">{{ mensaje }}</p>
          <button mat-stroked-button type="button" (click)="buscar()"><app-icon name="retry" />Reintentar</button>
        </div>
      } @else if (resultado(); as r) {
        @if (r.status === 'UNAVAILABLE') {
          <div role="alert" class="mt-4 rounded-xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
            <strong class="block">No pudimos completar la búsqueda</strong>
            <p class="mt-1 mb-3">No está disponible el contexto del problema o el catálogo. No mostramos resultados para evitar sugerencias no relacionadas.</p>
            <button mat-stroked-button type="button" (click)="buscar()"><app-icon name="retry" />Reintentar</button>
          </div>
        } @else {
          @if (r.problem; as p) {
            <p class="mt-4 mb-0 text-sm text-kl-body">
              Tema identificado: <strong class="text-kl-text">{{ p.topics.join(', ') || 'sin temas' }}</strong>
              · Dificultad: <strong class="text-kl-text">{{ etiquetaDificultad(p.difficulty) }}</strong>
            </p>
          }
          <h3 class="mt-5 mb-2 text-sm font-bold">Coincidencias directas</h3>
          @if (r.direct.length === 0) {
            <p role="status" class="m-0 rounded-xl border border-solid border-amber-400/60 bg-amber-400/10 p-3 text-sm text-amber-300">
              No hay materiales vinculados directamente con este problema.
            </p>
          } @else {
            <ul class="m-0 flex list-none flex-col gap-2 p-0" aria-label="Coincidencias directas">
              @for (h of r.direct; track $index) {
                <li class="rounded-xl border border-solid border-kl-border-strong bg-[var(--kl-card-from)] p-3 text-sm">
                  <ng-container [ngTemplateOutlet]="detalle" [ngTemplateOutletContext]="{ $implicit: h }" />
                </li>
              }
            </ul>
          }
          @if (r.related.length > 0) {
            <h3 class="mt-5 mb-1 text-sm font-bold">Temas relacionados</h3>
            <p class="mt-0 mb-2 text-xs text-kl-muted">No son coincidencias directas: apoyan temas cercanos al problema.</p>
            <ul class="m-0 flex list-none flex-col gap-2 p-0" aria-label="Temas relacionados">
              @for (h of r.related; track $index) {
                <li class="rounded-xl border border-dashed border-amber-400/60 p-3 text-sm">
                  <ng-container [ngTemplateOutlet]="detalle" [ngTemplateOutletContext]="{ $implicit: h }" />
                  <p class="mt-2 mb-0 text-xs text-amber-300">
                    Tema relacionado@if (h.relatedTopic) { : {{ h.relatedTopic }} }
                    @if (h.reason) { · {{ h.reason }} }
                  </p>
                </li>
              }
            </ul>
          }
        }
      }
    </section>

    <ng-template #detalle let-h>
      <p class="m-0 font-semibold text-kl-heading">{{ h.title }}</p>
      <p class="m-0 text-xs text-kl-muted">{{ h.source || 'Fuente sin especificar' }}@if (h.page !== null) { · p. {{ h.page }} } · {{ etiquetaDificultad(h.difficulty) }}</p>
      @if (h.topics.length > 0) {
        <p class="mt-1 mb-0 flex flex-wrap gap-1.5">
          @for (t of h.topics; track t) {
            <span class="kl-chip rounded-full border border-solid border-kl-border-strong bg-white/3 px-2.5 py-0.5 text-[11px] text-kl-body">{{ t }}</span>
          }
        </p>
      }
      @if (h.snippet) {
        <p class="mt-1 mb-0 text-[13px] leading-5 text-kl-body">{{ h.snippet }}</p>
      }
    </ng-template>
  `,
})
export class RecursosRelacionados {
  private readonly api = inject(KnowledgeApi);

  readonly competitionProblemId = input.required<number>();
  readonly teamId = input<number | null>(null);

  protected readonly etiquetaDificultad = etiquetaDificultad;
  protected readonly solicitado = signal(false);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly resultado = signal<ProblemResources | null>(null);
  private pedido = 0;

  constructor() {
    // Otro problema: se descarta lo cargado para no mostrar recursos del anterior.
    effect(() => {
      this.competitionProblemId();
      this.pedido++;
      this.solicitado.set(false);
      this.cargando.set(false);
      this.error.set(null);
      this.resultado.set(null);
    });
  }

  protected buscar(): void {
    const actual = ++this.pedido;
    this.solicitado.set(true);
    this.cargando.set(true);
    this.error.set(null);
    this.resultado.set(null);
    this.api.forProblem(this.competitionProblemId(), this.teamId()).subscribe({
      next: (resultado) => {
        if (actual !== this.pedido) return;
        this.resultado.set(resultado);
        this.cargando.set(false);
      },
      error: (fallo: unknown) => {
        if (actual !== this.pedido) return;
        this.error.set(knowledgeError(fallo).message);
        this.cargando.set(false);
      },
    });
  }
}

