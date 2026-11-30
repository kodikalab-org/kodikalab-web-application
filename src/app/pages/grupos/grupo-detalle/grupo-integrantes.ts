import { Component, effect, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { apiError } from '../../../core/api';
import { GroupHubApi, GroupMember } from '../../../core/group-hub-api';
import { Icon } from '../../../shared/icon/icon';
import { Loader } from '../../../shared/loader/loader';
import { plural } from '../../../shared/plural';
import { iniciales } from '../mis-grupos/presentacion';
import { CLASE_TARJETA } from './pestanas';

/** Pestaña «Integrantes»: nombre, usuario de Codeforces, problemas resueltos y posición. Sin correos. */
@Component({
  selector: 'app-grupo-integrantes',
  imports: [Icon, Loader, MatButtonModule],
  template: `
    @if (cargando()) {
      <app-loader label="Cargando integrantes…" [rows]="4" />
    } @else if (error()) {
      <div role="alert" class="rounded-2xl border border-solid border-kl-danger bg-kl-danger/10 p-4 text-sm">
        <p class="mt-0 mb-3">{{ error() }}</p>
        <button mat-stroked-button type="button" (click)="cargar()"><app-icon name="retry" />Reintentar</button>
      </div>
    } @else if (integrantes().length === 0) {
      <p class="rounded-2xl bg-kl-surface-raised p-10 text-center text-sm text-kl-muted">Este grupo todavía no tiene integrantes activos.</p>
    } @else {
      <p class="mt-0 mb-3 text-sm text-kl-body">
        {{ plural(integrantes().length, 'integrante') }} · ordenados por problemas resueltos
      </p>
      <ol class="m-0 flex list-none flex-col gap-2 p-0" aria-label="Ranking de integrantes">
        @for (integrante of integrantes(); track integrante.membershipId) {
          <li
            [class]="tarjeta + ' grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 p-3 sm:grid-cols-[52px_minmax(0,1fr)_200px_110px] sm:gap-4 sm:p-4'"
            [class.ring-1]="esYo(integrante)"
            [class.ring-kl-accent]="esYo(integrante)"
            [attr.aria-current]="esYo(integrante) ? 'true' : null"
          >
            <span
              class="flex size-10 items-center justify-center rounded-full font-mono text-sm sm:size-11"
              [class]="integrante.position <= 3 && integrante.acceptedProblems > 0 ? medalla(integrante.position) : 'bg-white/6 text-kl-body'"
              [attr.aria-label]="'Posición ' + integrante.position"
              >{{ integrante.position }}</span
            >
            <div class="flex min-w-0 items-center gap-3">
              <span class="hidden size-9 shrink-0 items-center justify-center rounded-lg bg-kl-accent/25 text-xs font-semibold sm:flex">{{ iniciales(integrante.fullName) }}</span>
              <p class="m-0 min-w-0 text-[15px] font-medium wrap-anywhere">
                {{ integrante.fullName }}
                @if (esYo(integrante)) {
                  <span class="ml-1 rounded-full bg-kl-accent/20 px-2 py-0.5 text-[11px] font-normal text-kl-accent-text">Tú</span>
                }
              </p>
            </div>
            <p class="m-0 hidden min-w-0 text-sm sm:block">
              @if (integrante.codeforcesHandle; as handle) {
                <a
                  class="inline-flex items-center gap-1.5 text-kl-accent-text"
                  [href]="'https://codeforces.com/profile/' + handle"
                  target="_blank"
                  rel="noopener"
                  [attr.aria-label]="'Perfil de Codeforces de ' + integrante.fullName"
                  >{{ handle }}<app-icon name="external" /></a
                >
              } @else {
                <span class="text-kl-muted">Sin Codeforces</span>
              }
            </p>
            <p class="m-0 text-right text-sm text-kl-body">
              <strong class="text-base text-kl-text">{{ integrante.acceptedProblems }}</strong>
              <span class="hidden sm:inline"> {{ integrante.acceptedProblems === 1 ? 'resuelto' : 'resueltos' }}</span>
            </p>
          </li>
        }
      </ol>
    }
  `,
})
export class GrupoIntegrantes {
  private readonly api = inject(GroupHubApi);

  readonly grupoId = input.required<number>();
  /** Membresía de la persona de la sesión, para resaltar su fila. */
  readonly miMembresiaId = input<number | null>(null);

  protected readonly integrantes = signal<GroupMember[]>([]);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');
  protected readonly tarjeta = CLASE_TARJETA;
  protected readonly plural = plural;
  protected readonly iniciales = iniciales;

  constructor() {
    effect(() => {
      this.grupoId();
      this.cargar();
    });
  }

  protected cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    this.api.members(this.grupoId()).subscribe({
      next: (integrantes) => {
        this.integrantes.set(integrantes);
        this.cargando.set(false);
      },
      error: (error: unknown) => {
        this.error.set(
          apiError(error) === 'No pudimos conectar con el servidor. Inténtalo de nuevo.'
            ? 'No pudimos calcular el ranking del grupo en este momento. Inténtalo de nuevo.'
            : apiError(error),
        );
        this.cargando.set(false);
      },
    });
  }

  protected esYo(integrante: GroupMember): boolean {
    return this.miMembresiaId() !== null && integrante.membershipId === this.miMembresiaId();
  }

  protected medalla(posicion: number): string {
    return posicion === 1
      ? 'bg-amber-300/25 text-amber-200'
      : posicion === 2
        ? 'bg-slate-300/20 text-slate-200'
        : 'bg-orange-400/20 text-orange-300';
  }
}
