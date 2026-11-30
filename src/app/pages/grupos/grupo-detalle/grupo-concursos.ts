import { Component, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { apiError } from '../../../core/api';
import { TeamApi, TeamCompetition } from '../../../core/team-api';
import { Icon } from '../../../shared/icon/icon';
import { Loader } from '../../../shared/loader/loader';
import { plural } from '../../../shared/plural';
import { CLASE_TARJETA, fechaCorta } from './pestanas';

const ESTADOS: Record<TeamCompetition['status'], { texto: string; clase: string }> = {
  PROGRAMADA: { texto: 'Programado', clase: 'border-amber-300/50 bg-amber-300/10 text-amber-300' },
  EN_CURSO: { texto: 'En curso', clase: 'border-green-400/50 bg-green-400/10 text-green-400' },
  FINALIZADA: { texto: 'Finalizado', clase: 'border-kl-border-strong bg-white/5 text-kl-body' },
};

/** Pestaña «Concursos»: concursos del grupo; el practicante entra al detalle, el coach a su gestión. */
@Component({
  selector: 'app-grupo-concursos',
  imports: [Icon, Loader, RouterLink, MatButtonModule],
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <p class="m-0 text-sm text-kl-body">
        @if (!cargando() && !error()) {
          {{ plural(concursos().length, 'concurso') }}
        }
      </p>
      @if (coach()) {
        <div class="flex flex-wrap gap-2">
          <a mat-flat-button routerLink="/coach/concursos/nuevo"><app-icon name="plus" />Nuevo concurso</a>
          <a mat-stroked-button routerLink="/coach/concursos"><app-icon name="trophy" />Gestionar concursos</a>
        </div>
      } @else {
        <a mat-stroked-button routerLink="/concursos"><app-icon name="trophy" />Todos mis concursos</a>
      }
    </div>

    @if (cargando()) {
      <app-loader label="Cargando concursos…" [rows]="3" />
    } @else if (error()) {
      <div role="alert" class="rounded-2xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
        <p class="mt-0 mb-3">{{ error() }}</p>
        <button mat-stroked-button type="button" (click)="cargar()"><app-icon name="retry" />Reintentar</button>
      </div>
    } @else if (concursos().length === 0) {
      <p class="rounded-2xl bg-kl-surface-raised p-10 text-center text-sm text-kl-muted">
        {{ coach() ? 'Este grupo todavía no tiene concursos. Crea el primero.' : 'Este grupo todavía no tiene concursos.' }}
      </p>
    } @else {
      <ul class="m-0 flex list-none flex-col gap-2 p-0">
        @for (concurso of concursos(); track concurso.competitionId) {
          <li [class]="tarjeta + ' flex flex-wrap items-center gap-4 p-4'">
            <div class="min-w-0 flex-1 wrap-anywhere">
              <p class="m-0 text-[15px] font-medium">{{ concurso.eventName }}</p>
              <p class="m-0 mt-1 text-xs text-kl-muted">
                {{ fecha(concurso.startsAt) }} – {{ fecha(concurso.endsAt) }} · {{ plural(concurso.problemsCount, 'problema') }}
              </p>
            </div>
            <span class="rounded-full border border-solid px-3 py-1 text-[11px] {{ estado(concurso).clase }}">{{ estado(concurso).texto }}</span>
            @if (!coach()) {
              <a mat-stroked-button [routerLink]="['/concursos', grupoId(), concurso.competitionId]">Ver concurso</a>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class GrupoConcursos {
  private readonly api = inject(TeamApi);

  readonly grupoId = input.required<number>();
  readonly coach = input(false);

  protected readonly concursos = signal<TeamCompetition[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  protected readonly tarjeta = CLASE_TARJETA;
  protected readonly plural = plural;
  protected readonly fecha = fechaCorta;

  constructor() {
    effect(() => {
      this.grupoId();
      this.cargar();
    });
  }

  protected estado(concurso: TeamCompetition) {
    return ESTADOS[concurso.status];
  }

  protected cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    this.api.competitions(this.grupoId()).subscribe({
      next: (concursos) => {
        this.concursos.set(concursos);
        this.cargando.set(false);
      },
      error: (error: unknown) => {
        this.error.set(apiError(error));
        this.cargando.set(false);
      },
    });
  }
}
