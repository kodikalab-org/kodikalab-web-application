import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, distinctUntilChanged, map, switchMap, tap, combineLatest, startWith } from 'rxjs';
import { apiError } from '../../../../core/api';
import { CompetitionsApi, Scoreboard } from '../../../../core/competitions-api';
import { positiveId } from '../../../../core/team-api';
import { Icon } from '../../../../shared/icon/icon';
import { Loader } from '../../../../shared/loader/loader';
import { KlScoreboard } from '../../../../shared/scoreboard/scoreboard';

type PageState = 'loading' | 'ready' | 'denied' | 'error';

/** `/coach/concursos/:competitionId/marcador`: the scoreboard of a contest of one of the coach's groups. */
@Component({
  selector: 'app-concurso-marcador',
  imports: [Icon, Loader, KlScoreboard, RouterLink, MatButtonModule],
  host: { class: 'block' },
  template: `
    <div class="kl-page-bg relative isolate flex-1 overflow-clip bg-kl-bg font-body text-kl-text">
      <main class="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-12 md:px-10">
        <header class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 class="m-0 font-display text-[32px] leading-[38px] font-bold tracking-[-1px] md:text-[40px] md:leading-[44px]">
              Marcador
            </h1>
            <p class="mt-2 mb-0 text-base font-light text-kl-body">Cómo va cada integrante en este concurso.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <a mat-stroked-button routerLink="/coach/concursos" [queryParams]="data() ? { teamId: data()!.teamId } : null"
              ><app-icon name="back" />Volver a concursos</a
            >
            @if (data(); as marcador) {
              <a mat-stroked-button routerLink="/coach/competencias" [queryParams]="{ teamId: marcador.teamId, competitionId: marcador.competitionId }"
                ><app-icon name="chart" />Resultado oficial</a
              >
            }
            @if (state() === 'ready') {
              <button mat-flat-button type="button" [disabled]="refreshing()" (click)="reload()"><app-icon name="retry" />Actualizar</button>
            }
          </div>
        </header>

        <div class="mt-6">
          @switch (state()) {
            @case ('loading') {
              <app-loader label="Consultando el marcador…" [rows]="3" />
            }
            @case ('denied') {
              <div role="alert" class="rounded-2xl border border-solid border-amber-400 bg-amber-400/10 p-4 text-sm">
                <strong class="block">No puedes ver este marcador</strong>
                <p class="mt-1 mb-0">El concurso no existe o no pertenece a uno de tus grupos.</p>
              </div>
            }
            @case ('error') {
              <div role="alert" class="rounded-2xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
                <p class="mt-0 mb-3">{{ error() }}</p>
                <button mat-stroked-button type="button" (click)="reload()"><app-icon name="retry" />Reintentar</button>
              </div>
            }
            @default {
              @if (error()) {
                <p role="alert" class="mt-0 mb-3 rounded-xl border border-solid border-amber-400 bg-amber-400/10 p-3 text-sm">
                  No pudimos actualizar el marcador. {{ error() }}
                </p>
              }
              <kl-scoreboard [data]="data()!" />
            }
          }
        </div>
      </main>
    </div>
  `,
})
export class ConcursoMarcador {
  private readonly api = inject(CompetitionsApi);
  private readonly reload$ = new Subject<void>();

  protected readonly state = signal<PageState>('loading');
  protected readonly data = signal<Scoreboard | null>(null);
  protected readonly refreshing = signal(false);
  protected readonly error = signal('');

  constructor() {
    const competitionId$ = inject(ActivatedRoute).paramMap.pipe(
      map((params) => positiveId(params.get('competitionId'))),
      distinctUntilChanged(),
      tap(() => {
        this.data.set(null);
        this.state.set('loading');
      }),
    );
    combineLatest([competitionId$, this.reload$.pipe(startWith(undefined))])
      .pipe(
        switchMap(([id]) => {
          if (!id) {
            this.state.set('denied');
            return EMPTY;
          }
          this.error.set('');
          // Keep the table on screen while a refresh is in flight.
          if (this.data()) this.refreshing.set(true);
          else this.state.set('loading');
          return this.api.standings(id).pipe(
            tap((data) => {
              this.data.set(data);
              this.refreshing.set(false);
              this.state.set('ready');
            }),
            catchError((e: unknown) => {
              this.refreshing.set(false);
              if (e instanceof HttpErrorResponse && (e.status === 403 || e.status === 404)) {
                this.data.set(null);
                this.state.set('denied');
              } else {
                this.error.set(apiError(e));
                if (!this.data()) this.state.set('error');
              }
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected reload() {
    this.reload$.next();
  }
}
