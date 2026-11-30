import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { DatePipe } from '@angular/common';
import { TeamPage } from '../../shared/team-page';
import { TeamFrame } from '../../shared/team-frame';
import { KlTableStyles } from '../../shared/table/table-styles';
import { criterionText } from './ranking-criteria';
import { HttpErrorResponse } from '@angular/common/http';
import { Ranking, LastRanking, Standing } from '../../core/team-api';
@Component({
  selector: 'app-ranking-live',
  imports: [TeamFrame, DatePipe, KlTableStyles],
  template: ` <kl-table-styles />
    <app-team-frame
      [page]="this"
      title="Ranking de mi grupo"
      description="Conoce el avance de los integrantes sin mezclar la actividad de otros grupos."
      [coach]="session.account()?.role === 'COACH'"
    >
      @if (previous(); as snapshot) {
        <section role="status" class="rounded-xl border border-solid border-amber-400 p-4">
          <strong>Último ranking válido</strong>
          <p class="mb-0">
            Calculado el {{ snapshot.calculatedAt | date: 'medium' }}. No corresponde a una
            actualización exitosa.
          </p>
        </section>
      }
      @if (ranking(); as ranking) {
        @if (ranking.status === 'NO_ACTIVITY') {
          <p role="status" class="rounded-xl border border-dashed border-kl-border-strong bg-white/2 p-5 text-center text-sm text-kl-muted">El grupo no tiene actividad registrada. Todavía no hay posiciones.</p>
        } @else {
          <section class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="kl-card min-w-0 wrap-anywhere rounded-2xl border border-kl-border-strong bg-kl-surface p-5">
              <p class="mt-0 mb-1 text-kl-muted">Integrantes incluidos</p>
              <strong class="font-display text-3xl">{{ ranking.members.length }}</strong>
              @if (groupName(); as name) {
                <p class="mt-1 mb-0 text-xs text-kl-muted">en {{ name }}</p>
              }
            </div>
            <div class="kl-card min-w-0 wrap-anywhere rounded-2xl border border-kl-border-strong bg-kl-surface p-5">
              <p class="mt-0 mb-1 text-kl-muted">Cómo se ordena</p>
              @if (criterion(ranking.orderingCriterion); as text) {
                <strong>{{ text }}</strong>
              }
              @if (hasTies(ranking) && criterion(ranking.tieCriterion); as tie) {
                <p class="mt-1 mb-0 text-sm text-kl-body">{{ tie }}</p>
              }
            </div>
          </section>
          <section class="kl-card kl-table-wrap rounded-2xl border border-solid border-kl-border bg-kl-surface">
            <table class="kl-table">
              <caption class="p-4 text-left font-bold">
                Ranking de {{ groupName() ?? 'tu grupo' }}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Posición</th>
                  <th scope="col">Integrante</th>
                  <th scope="col" class="kl-end">Problemas aceptados</th>
                </tr>
              </thead>
              <tbody>
                @for (member of ranking.members; track member.membershipId) {
                  <tr [class.rk-mine]="isMine(member)" [attr.aria-current]="isMine(member) ? 'true' : null">
                    <td class="kl-num">
                      <span [class]="medal(member.position)">{{ member.position }}</span>
                    </td>
                    <th scope="row" class="wrap-break-word" [class.font-bold]="member.position <= 3">
                      {{ member.fullName }}
                      @if (isMine(member)) {
                        <span class="ml-1 text-xs font-normal text-kl-accent-text">(tú)</span>
                      }
                    </th>
                    <td class="kl-num kl-end" [class.font-bold]="member.position <= 3">{{ member.acceptedProblems }}</td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="3" class="kl-table-empty">No hay integrantes activos incluidos.</td>
                  </tr>
                }
              </tbody>
            </table>
          </section>
        }
      }
    </app-team-frame>`,
  styles: `
    .rk-mine > * { background: color-mix(in srgb, var(--kl-accent) 18%, transparent); }
    .rk-mine > :first-child { box-shadow: inset 3px 0 0 var(--kl-accent-text); }
    .rk-medal { display: inline-flex; width: 1.75rem; height: 1.75rem; align-items: center; justify-content: center; border-radius: 50%; font-weight: 700; color: #1f2937; }
    .rk-gold { background: #fbbf24; }
    .rk-silver { background: #cbd5e1; }
    .rk-bronze { background: #d6a074; }
  `,
})
export class RankingLive extends TeamPage {
  readonly ranking = signal<Ranking | null>(null);
  readonly previous = signal<LastRanking | null>(null);
  private readonly destroyRef = inject(DestroyRef);
  private readonly frame = viewChild(TeamFrame);
  private readonly myUserId = signal<number | null>(null);
  /** Name of the group, read from the groups the frame already loaded. */
  protected readonly groupName = computed(() => {
    const id = this.ranking()?.teamId ?? this.teamId();
    return this.frame()?.teams().find((group) => group.groupId === id)?.name ?? null;
  });
  protected readonly criterion = criterionText;
  protected isMine(member: Standing) {
    const id = this.myUserId();
    return id !== null && member.userId === id;
  }
  protected medal(position: number) {
    if (position > 3) return '';
    return 'rk-medal ' + ['rk-gold', 'rk-silver', 'rk-bronze'][position - 1];
  }
  /** True when the service gave two members the same position. */
  protected hasTies(ranking: Ranking) {
    return new Set(ranking.members.map((m) => m.position)).size < ranking.members.length;
  }
  protected clear() {
    this.ranking.set(null);
    this.previous.set(null);
    this.myUserId.set(null);
  }
  reload() {
    const id = this.teamId();
    if (!id || this.saving()) return;
    this.clear();
    if (this.session.account()?.role === 'PRACTICANTE') {
      const version = this.version;
      this.api
        .progress(id)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (progress) => {
            if (version === this.version) this.myUserId.set((progress.userId as number | null) ?? null);
          },
          error: () => undefined,
        });
    }
    this.read(
      this.api.ranking(id),
      (value) => this.ranking.set(value),
      (e) => {
        if (e instanceof HttpErrorResponse && [409, 503].includes(e.status)) {
          const snapshot = e.error?.lastValidRanking as LastRanking | undefined;
          if (
            snapshot?.ranking?.teamId === id &&
            Array.isArray(snapshot.ranking.members) &&
            snapshot.calculatedAt
          ) {
            this.previous.set(snapshot);
            this.ranking.set(snapshot.ranking);
          }
        }
      },
    );
  }
}
