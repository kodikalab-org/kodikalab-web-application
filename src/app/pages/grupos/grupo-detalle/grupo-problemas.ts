import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { apiError } from '../../../core/api';
import { AssignedProblem, TeamsApi } from '../../../core/teams-api';
import { Icon } from '../../../shared/icon/icon';
import { Loader } from '../../../shared/loader/loader';
import { plural } from '../../../shared/plural';
import { CLASE_TARJETA } from './pestanas';

/**
 * Pestaña «Problemas»: los problemas que el coach asignó al grupo (`GET /problems/assigned`).
 * La lista completa, con filtros y estado personal, sigue en su propia pantalla; desde aquí
 * se llega con un enlace que ya trae el grupo.
 */
@Component({
  selector: 'app-grupo-problemas',
  imports: [Icon, Loader, RouterLink, MatButtonModule],
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p class="m-0 text-sm text-kl-body">
        @if (!cargando() && !error()) {
          {{ plural(problemas().length, 'problema') }} asignados al grupo
        }
      </p>
      <div class="flex flex-wrap gap-2">
        @if (coach()) {
          <a mat-flat-button routerLink="/coach/asignar-problema"><app-icon name="plus" />Asignar problema</a>
          <a mat-stroked-button routerLink="/coach/problemas-asignados" [queryParams]="{ teamId: grupoId() }"
            ><app-icon name="list" />Lista completa</a
          >
        } @else {
          <a mat-stroked-button routerLink="/practicante/problemas-asignados" [queryParams]="{ teamId: grupoId() }"
            ><app-icon name="list" />Filtrar y registrar</a
          >
        }
      </div>
    </div>

    @if (cargando()) {
      <app-loader label="Cargando problemas…" [rows]="3" />
    } @else if (error()) {
      <div role="alert" class="rounded-2xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
        <p class="mt-0 mb-3">{{ error() }}</p>
        <button mat-stroked-button type="button" (click)="cargar()"><app-icon name="retry" />Reintentar</button>
      </div>
    } @else if (problemas().length === 0) {
      <p class="rounded-2xl bg-kl-surface-raised p-10 text-center text-sm text-kl-muted">
        {{ coach() ? 'Todavía no asignaste problemas a este grupo.' : 'El coach todavía no asignó problemas a este grupo.' }}
      </p>
    } @else {
      <ul class="m-0 flex list-none flex-col gap-2 p-0">
        @for (item of problemas(); track item.competitionProblemId) {
          <li [class]="tarjeta + ' flex flex-wrap items-center gap-4 p-4'">
            <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-kl-accent/25 font-mono text-sm">{{ item.letter }}</span>
            <div class="min-w-0 flex-1 wrap-anywhere">
              <p class="m-0 text-[15px] font-medium">{{ item.problem.title }}</p>
              <p class="m-0 mt-1 text-xs text-kl-muted">
                {{ item.problem.sourcePlatform || 'Plataforma' }} · {{ item.problem.difficultyRating || 'sin dificultad' }} · {{ item.competition.name }}
              </p>
              @if (item.problem.topics.length) {
                <p class="m-0 mt-1 text-xs text-kl-body">{{ item.problem.topics.join(' · ') }}</p>
              }
            </div>
            @if (!coach()) {
              <a
                mat-flat-button
                [routerLink]="['/practicante/problemas-asignados/detalle', item.competitionProblemId]"
                [queryParams]="{ teamId: grupoId() }"
                >Ver problema</a
              >
            }
            @if (item.problem.url) {
              <a mat-stroked-button [href]="item.problem.url" target="_blank" rel="noopener"><app-icon name="external" />Codeforces</a>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class GrupoProblemas {
  private readonly api = inject(TeamsApi);

  readonly grupoId = input.required<number>();
  readonly coach = input(false);

  protected readonly problemas = signal<AssignedProblem[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  protected readonly tarjeta = CLASE_TARJETA;
  protected readonly plural = plural;

  constructor() {
    effect(() => {
      this.grupoId();
      this.cargar();
    });
  }

  protected cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    this.api.assignedProblems(this.grupoId()).subscribe({
      next: (respuesta) => {
        this.problemas.set(respuesta.items);
        this.cargando.set(false);
      },
      error: (error: unknown) => {
        this.error.set(apiError(error));
        this.cargando.set(false);
      },
    });
  }
}
