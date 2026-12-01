import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { apiError } from '../../../core/api';
import { PLATFORM_LABEL } from '../../../core/problems-api';
import { AssignedProblem, TeamsApi } from '../../../core/teams-api';
import { Icon } from '../../../shared/icon/icon';
import { Loader } from '../../../shared/loader/loader';
import { KlTableStyles } from '../../../shared/table/table-styles';
import { plural } from '../../../shared/plural';

/**
 * Pestaña «Problemas»: los problemas que el coach asignó al grupo (`GET /problems/assigned`).
 * La lista completa, con filtros y estado personal, sigue en su propia pantalla; desde aquí
 * se llega con un enlace que ya trae el grupo.
 */
@Component({
  selector: 'app-grupo-problemas',
  imports: [Icon, KlTableStyles, Loader, RouterLink, MatButtonModule],
  template: `
    <kl-table-styles />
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
      <div class="kl-rows-head" [style.--kl-cols]="columnas" aria-hidden="true">
        <span>Letra</span>
        <span>Título</span>
        <span>Competencia</span>
        <span>Dificultad</span>
        <span>Temas</span>
        <span class="text-right">Enlace</span>
      </div>
      <ul class="kl-rows" [style.--kl-cols]="columnas">
        @for (item of problemas(); track item.competitionProblemId) {
          <li class="kl-row">
            <span
              class="flex size-9 items-center justify-center rounded-lg bg-linear-to-b from-[var(--kl-cta-from)] to-[var(--kl-accent)] font-bold text-white"
              ><span class="sr-only">Letra </span>{{ item.letter }}</span
            >
            <div class="min-w-0">
              @if (!coach()) {
                <a
                  class="kl-row-link"
                  [routerLink]="['/practicante/problemas-asignados/detalle', item.competitionProblemId]"
                  [queryParams]="{ teamId: grupoId() }"
                  >{{ item.problem.title }}</a
                >
              } @else if (item.problem.url) {
                <a class="kl-row-link inline-flex items-center gap-1.5" [href]="item.problem.url" target="_blank" rel="noopener noreferrer"
                  >{{ item.problem.title }}<app-icon name="external" /><span class="sr-only">(se abre en Codeforces, pestaña nueva)</span></a
                >
              } @else {
                <p class="m-0 font-semibold text-kl-heading">{{ item.problem.title }}</p>
              }
              <p class="m-0 font-mono text-xs text-kl-muted">
                {{ item.problem.sourceCode || '—' }}
                @if (item.problem.sourcePlatform; as plataforma) {
                  · {{ plataformaTexto(plataforma) }}
                }
              </p>
            </div>
            <p class="kl-row-sub m-0 text-[13px] text-kl-body">{{ item.competition.name }}</p>
            <p class="kl-row-sub kl-num m-0 text-kl-body">
              <span class="text-xs text-kl-muted xl:sr-only">Dificultad </span>{{ item.problem.difficultyRating || '—' }}
            </p>
            <div class="kl-row-sub flex flex-wrap items-center gap-1.5">
              @for (tema of item.problem.topics; track tema) {
                <span class="kl-chip rounded-full border border-solid border-kl-border-strong bg-white/4 px-2.5 py-0.5 text-xs text-kl-body">{{ tema }}</span>
              }
            </div>
            <div class="kl-row-sub xl:text-right">
              @if (!coach() && item.problem.url) {
                <a
                  class="kl-row-action inline-flex items-center gap-1 rounded text-[13px] text-kl-accent-link hover:underline"
                  [href]="item.problem.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  [attr.aria-label]="'Abrir ' + item.problem.title + ' en Codeforces (se abre en una pestaña nueva)'"
                  ><app-icon name="external" />Codeforces</a
                >
              }
            </div>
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
  protected readonly columnas = '40px minmax(0, 1.6fr) minmax(0, 1.2fr) 90px minmax(0, 1.2fr) 120px';
  protected readonly plural = plural;

  protected plataformaTexto(plataforma: string): string {
    return (PLATFORM_LABEL as Record<string, string>)[plataforma] ?? plataforma;
  }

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
