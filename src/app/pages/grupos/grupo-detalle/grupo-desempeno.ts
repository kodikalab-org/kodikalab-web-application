import { Component, effect, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { TeamSummary, TeamSummaryApi, summaryError } from '../../../core/team-summary-api';
import { Icon } from '../../../shared/icon/icon';
import { Loader } from '../../../shared/loader/loader';
import { CLASE_TARJETA } from './pestanas';

/** US-17 (coach dueño): resumen del desempeño del Grupo con avances, aspectos por reforzar y el alcance de la evidencia. */
@Component({
  selector: 'app-grupo-desempeno',
  imports: [Icon, Loader, MatButtonModule, NgTemplateOutlet],
  template: `
    <section [class]="tarjeta + ' mt-5 p-6'" aria-label="Resumen de desempeño del Grupo">
      <h2 class="mt-0 mb-1 font-display text-lg">Resumen de desempeño</h2>
      @if (cargando()) {
        <app-loader label="Preparando el resumen…" [rows]="2" />
      } @else if (error(); as mensaje) {
        <div role="alert" class="rounded-xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
          <p class="mt-0 mb-3">{{ mensaje }}</p>
          <button mat-stroked-button type="button" (click)="cargar()"><app-icon name="retry" />Reintentar</button>
        </div>
      } @else if (resumen(); as r) {
        @if (r.period) {
          <p class="mt-0 mb-4 text-xs text-kl-muted">Periodo: {{ r.period }}</p>
        }
        @if (r.status === 'NO_DATA') {
          <div role="status" class="rounded-xl border border-solid border-kl-border-strong bg-white/3 p-4 text-sm">
            <strong class="block">Todavía no hay datos suficientes</strong>
            <p class="mt-1 mb-0 text-kl-body">No generamos conclusiones para evitar interpretaciones engañosas.</p>
            @if (r.unavailable.length > 0) {
              <p class="mt-3 mb-1 text-xs text-kl-muted">Información no disponible</p>
              <ul class="m-0 pl-5 text-sm text-kl-body" aria-label="Información no disponible">
                @for (u of r.unavailable; track $index) {
                  <li>{{ u }}</li>
                }
              </ul>
            }
          </div>
        } @else {
          @if (r.status === 'LIMITED_ACTIVITY') {
            <p role="status" class="mt-0 mb-4 rounded-xl border border-solid border-amber-400/60 bg-amber-400/10 p-3 text-sm text-amber-300">
              <strong>Actividad limitada.</strong> Este resumen usa solo los datos disponibles y su alcance es parcial: las observaciones sin respaldo suficiente se muestran aparte.
            </p>
          }
          @if (r.metrics.length > 0) {
            <dl class="m-0 mb-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
              @for (m of r.metrics; track $index) {
                <div class="rounded-xl bg-white/4 p-3">
                  <dt class="text-xs tracking-wide text-kl-muted uppercase">{{ m.label }}</dt>
                  <dd class="kl-num m-0 mt-1">{{ m.value }}</dd>
                </div>
              }
            </dl>
          }
          <div class="grid gap-5 md:grid-cols-2">
            <div>
              <h3 class="mt-0 mb-2 text-sm font-bold">Avances</h3>
              <ng-container [ngTemplateOutlet]="lista" [ngTemplateOutletContext]="{ items: r.strengths, vacio: 'Sin avances identificados todavía.', etiqueta: 'Avances' }" />
            </div>
            <div>
              <h3 class="mt-0 mb-2 text-sm font-bold">Por reforzar</h3>
              <ng-container [ngTemplateOutlet]="lista" [ngTemplateOutletContext]="{ items: r.toReinforce, vacio: 'Sin aspectos por reforzar identificados.', etiqueta: 'Por reforzar' }" />
            </div>
            <div>
              <h3 class="mt-0 mb-2 text-sm font-bold">Observaciones confirmadas</h3>
              <ng-container [ngTemplateOutlet]="lista" [ngTemplateOutletContext]="{ items: r.confirmed, vacio: 'Ninguna observación confirmada.', etiqueta: 'Observaciones confirmadas' }" />
            </div>
            <div>
              <h3 class="mt-0 mb-2 text-sm font-bold">Requieren más evidencia</h3>
              <ng-container [ngTemplateOutlet]="lista" [ngTemplateOutletContext]="{ items: r.needsEvidence, vacio: 'Ninguna observación pendiente de evidencia.', etiqueta: 'Requieren más evidencia' }" />
            </div>
          </div>
          @if (r.unavailable.length > 0) {
            <p class="mt-5 mb-1 text-xs text-kl-muted">Información no disponible</p>
            <ul class="m-0 pl-5 text-sm text-kl-body" aria-label="Información no disponible">
              @for (u of r.unavailable; track $index) {
                <li>{{ u }}</li>
              }
            </ul>
          }
        }
      }
    </section>

    <ng-template #lista let-items="items" let-vacio="vacio" let-etiqueta="etiqueta">
      @if (items.length === 0) {
        <p class="m-0 text-sm text-kl-muted">{{ vacio }}</p>
      } @else {
        <ul class="m-0 flex list-none flex-col gap-2 p-0" [attr.aria-label]="etiqueta">
          @for (i of items; track $index) {
            <li class="rounded-xl bg-white/4 p-3 text-sm">
              <p class="m-0 font-semibold">{{ i.title }}</p>
              @if (i.detail) {
                <p class="m-0 text-kl-body">{{ i.detail }}</p>
              }
              @if (i.evidence) {
                <p class="m-0 mt-1 text-xs text-kl-muted">Evidencia: {{ i.evidence }}</p>
              }
            </li>
          }
        </ul>
      }
    </ng-template>
  `,
})
export class GrupoDesempeno {
  private readonly api = inject(TeamSummaryApi);

  readonly grupoId = input.required<number>();

  protected readonly tarjeta = CLASE_TARJETA;
  protected readonly resumen = signal<TeamSummary | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  private pedido = 0;

  constructor() {
    effect(() => {
      this.grupoId();
      this.cargar();
    });
  }

  protected cargar(): void {
    const actual = ++this.pedido;
    this.cargando.set(true);
    this.error.set(null);
    this.api.summary(this.grupoId()).subscribe({
      next: (resumen) => {
        if (actual !== this.pedido) return;
        this.resumen.set(resumen);
        this.cargando.set(false);
      },
      error: (fallo: unknown) => {
        if (actual !== this.pedido) return;
        this.resumen.set(null);
        this.error.set(summaryError(fallo));
        this.cargando.set(false);
      },
    });
  }
}
