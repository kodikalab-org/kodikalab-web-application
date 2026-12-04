import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { apiError } from '../../../core/api';
import { TeamApi, TopicReport } from '../../../core/team-api';
import { TopicProgressApi } from '../../../core/topic-progress-api';
import { Icon } from '../../../shared/icon/icon';
import { Loader } from '../../../shared/loader/loader';
import { plural } from '../../../shared/plural';
import { CLASE_TARJETA } from './pestanas';

/** Datos que el reporte del backend exige, según el campo que señala en su respuesta 409. */
const DATOS_FALTANTES: Record<string, string> = {
  members: 'integrantes activos en el grupo',
  assignments: 'un concurso finalizado con problemas asignados',
  resolutions: 'envíos con veredicto de integrantes activos en concursos finalizados',
};

/**
 * Qué dato falta cuando el reporte no se puede calcular todavía, o `null` si es una falla real. El backend responde
 * 409 tanto para «aún no hay datos» (sus mensajes empiezan con «No hay») como para datos inconsistentes.
 */
function datoFaltante(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse) || error.status !== 409) return null;
  const errores: unknown = error.error?.errors;
  if (!errores || typeof errores !== 'object') return null;
  const campo = Object.entries(errores).find(
    ([clave, mensaje]) => clave in DATOS_FALTANTES && typeof mensaje === 'string' && mensaje.startsWith('No hay '),
  )?.[0];
  return campo ? DATOS_FALTANTES[campo] : null;
}

/**
 * Pestaña «Progreso». El practicante ve su avance por tema dentro de este grupo; el coach ve
 * la cobertura del grupo por tema, con los más débiles marcados.
 */
@Component({
  selector: 'app-grupo-progreso',
  imports: [Icon, Loader, RouterLink, MatButtonModule],
  template: `
    @if (coach()) {
      @if (cargandoCoach()) {
        <app-loader label="Cargando el rendimiento del grupo…" [rows]="3" />
      } @else if (faltante(); as falta) {
        <div role="status" class="rounded-2xl bg-kl-surface-raised p-6 text-center text-sm sm:p-10">
          <strong class="block text-base">Todavía no hay datos para medir el rendimiento</strong>
          <p class="mx-auto mt-2 mb-0 max-w-xl text-kl-body">
            El reporte por tema necesita integrantes activos, un concurso finalizado con problemas asignados y al menos un
            envío con veredicto de esos integrantes.
          </p>
          <p class="mt-2 mb-4 text-kl-muted">Falta ahora: {{ falta }}.</p>
          <a mat-stroked-button routerLink="/coach/concursos" [queryParams]="{ teamId: grupoId() }"><app-icon name="trophy" />Gestionar concursos</a>
        </div>
      } @else if (errorCoach()) {
        <div role="alert" class="rounded-2xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
          <p class="mt-0 mb-3">{{ errorCoach() }}</p>
          <button mat-stroked-button type="button" (click)="cargarCoach()"><app-icon name="retry" />Reintentar</button>
        </div>
      } @else if (reporte(); as reporte) {
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p class="m-0 text-sm text-kl-body">Cobertura del grupo por tema · {{ plural(reporte.activeMembers, 'integrante activo', 'integrantes activos') }}</p>
          <a mat-stroked-button routerLink="/coach/rendimiento" [queryParams]="{ teamId: grupoId() }"><app-icon name="chart" />Ver rendimiento del grupo</a>
        </div>
        @if (reporte.topics.length === 0) {
          <p class="rounded-2xl bg-kl-surface-raised p-10 text-center text-sm text-kl-muted">
            Todavía no hay problemas asignados con temas para medir el rendimiento.
          </p>
        } @else {
          <ul class="m-0 flex list-none flex-col gap-2 p-0">
            @for (tema of reporte.topics; track tema.topicId) {
              <li [class]="tarjeta + ' p-4'">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="m-0 text-[15px] font-medium">
                    {{ tema.topicName }}
                    @if (tema.lowestCoverage) {
                      <span class="ml-2 rounded-full border border-solid border-amber-300/50 bg-amber-300/10 px-2 py-0.5 text-[11px] font-normal text-amber-300">Más débil</span>
                    }
                  </p>
                  <p class="m-0 text-xs text-kl-muted">{{ tema.solvedProblems }} de {{ tema.assignedProblems }} resueltos</p>
                </div>
                <div class="mt-3 h-2 overflow-hidden rounded-full bg-white/8" role="img" [attr.aria-label]="'Cobertura de ' + tema.topicName + ': ' + tema.coveragePercentage + '%'">
                  <div class="h-full rounded-full" [class]="tema.lowestCoverage ? 'bg-amber-300' : 'bg-kl-accent'" [style.width.%]="tema.coveragePercentage"></div>
                </div>
              </li>
            }
          </ul>
        }
      }
    } @else {
      @let estado = progreso;
      @if (estado.loading()) {
        <app-loader label="Cargando tu progreso…" [rows]="3" />
      } @else if (estado.error(); as fallo) {
        <div role="alert" class="rounded-2xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
          <p class="mt-0 mb-3">{{ fallo.message }}</p>
          @if (fallo.retryable) {
            <button mat-stroked-button type="button" (click)="cargarPracticante()"><app-icon name="retry" />Reintentar</button>
          }
        </div>
      } @else if (estado.progress(); as datos) {
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p class="m-0 text-sm text-kl-body">
            Has resuelto <strong class="text-kl-text">{{ datos.solvedProblems }}</strong> de {{ plural(datos.assignedProblems, 'problema asignado', 'problemas asignados') }}
          </p>
          <a mat-stroked-button routerLink="/progreso" [queryParams]="{ equipo: grupoId() }"><app-icon name="chart" />Ver progreso por tema</a>
        </div>
        @if (datos.topics.length === 0) {
          <p class="rounded-2xl bg-kl-surface-raised p-10 text-center text-sm text-kl-muted">Todavía no hay temas con problemas asignados en este grupo.</p>
        } @else {
          <ul class="m-0 flex list-none flex-col gap-2 p-0">
            @for (tema of datos.topics; track tema.topicId) {
              <li [class]="tarjeta + ' p-4'">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <p class="m-0 text-[15px] font-medium">
                    {{ tema.topicName }}
                    @if (tema.needsReinforcement) {
                      <span class="ml-2 rounded-full border border-solid border-amber-300/50 bg-amber-300/10 px-2 py-0.5 text-[11px] font-normal text-amber-300">Por reforzar</span>
                    }
                  </p>
                  <p class="m-0 text-xs text-kl-muted">{{ tema.solvedProblems }} de {{ tema.assignedProblems }} resueltos</p>
                </div>
                <div class="mt-3 h-2 overflow-hidden rounded-full bg-white/8" role="img" [attr.aria-label]="'Avance en ' + tema.topicName + ': ' + tema.coveragePercentage + '%'">
                  <div class="h-full rounded-full" [class]="tema.needsReinforcement ? 'bg-amber-300' : 'bg-kl-accent'" [style.width.%]="tema.coveragePercentage"></div>
                </div>
              </li>
            }
          </ul>
        }
      }
    }
  `,
})
export class GrupoProgreso {
  private readonly teamApi = inject(TeamApi);
  protected readonly progreso = inject(TopicProgressApi);

  readonly grupoId = input.required<number>();
  readonly coach = input(false);

  protected readonly reporte = signal<TopicReport | null>(null);
  protected readonly cargandoCoach = signal(false);
  protected readonly errorCoach = signal('');
  protected readonly faltante = signal<string | null>(null);
  protected readonly tarjeta = CLASE_TARJETA;
  protected readonly plural = plural;

  constructor() {
    effect(() => {
      this.grupoId();
      if (this.coach()) this.cargarCoach();
      else this.cargarPracticante();
    });
  }

  protected cargarPracticante(): void {
    this.progreso.load(this.grupoId());
  }

  protected cargarCoach(): void {
    this.cargandoCoach.set(true);
    this.errorCoach.set('');
    this.faltante.set(null);
    this.reporte.set(null);
    this.teamApi.topics(this.grupoId()).subscribe({
      next: (reporte) => {
        this.reporte.set(reporte);
        this.cargandoCoach.set(false);
      },
      error: (error: unknown) => {
        const falta = datoFaltante(error);
        this.faltante.set(falta);
        if (!falta) this.errorCoach.set(apiError(error));
        this.cargandoCoach.set(false);
      },
    });
  }
}
