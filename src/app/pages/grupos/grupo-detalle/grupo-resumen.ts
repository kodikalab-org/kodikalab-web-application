import { Component, computed, input, signal } from '@angular/core';
import { Icon } from '../../../shared/icon/icon';
import { plural } from '../../../shared/plural';
import { etiquetaGrupo, claseGrupo, nivelTexto } from '../mis-grupos/presentacion';
import { GrupoDesempeno } from './grupo-desempeno';
import { CLASE_TARJETA, VistaGrupo, etiquetaVisibilidad } from './pestanas';

/** Pestaña «Resumen»: la ficha del grupo; el coach dueño también ve su código de invitación. */
@Component({
  selector: 'app-grupo-resumen',
  imports: [Icon, GrupoDesempeno],
  template: `
    @let g = grupo();
    <section [class]="tarjeta + ' p-6'" aria-label="Información del grupo">
      <h2 class="mt-0 mb-2 font-display text-lg">Acerca del grupo</h2>
      <p class="mt-0 mb-5 max-w-[720px] text-sm leading-6 text-kl-body">{{ g.description || 'Este grupo todavía no tiene descripción.' }}</p>
      <dl class="m-0 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div class="rounded-xl bg-white/4 p-3">
          <dt class="text-xs tracking-wide text-kl-muted uppercase">Nivel esperado</dt>
          <dd class="m-0 mt-1">{{ nivel(g.expectedLevel) }}</dd>
        </div>
        <div class="rounded-xl bg-white/4 p-3">
          <dt class="text-xs tracking-wide text-kl-muted uppercase">Horario</dt>
          <dd class="m-0 mt-1 wrap-anywhere">{{ g.sessionSchedule || 'Por definir' }}</dd>
        </div>
        <div class="rounded-xl bg-white/4 p-3">
          <dt class="text-xs tracking-wide text-kl-muted uppercase">Cupo</dt>
          <dd class="m-0 mt-1">{{ cupo() }}</dd>
        </div>
        <div class="rounded-xl bg-white/4 p-3">
          <dt class="text-xs tracking-wide text-kl-muted uppercase">Visibilidad</dt>
          <dd class="m-0 mt-1">{{ visibilidad(g.visibility) }}</dd>
        </div>
        <div class="rounded-xl bg-white/4 p-3">
          <dt class="text-xs tracking-wide text-kl-muted uppercase">Estado</dt>
          <dd class="m-0 mt-1">
            <span class="rounded-full border border-solid px-2.5 py-0.5 text-xs {{ clase(g.status) }}">{{ etiqueta(g.status) }}</span>
          </dd>
        </div>
      </dl>
    </section>

    @if (coach()) {
      <app-grupo-desempeno [grupoId]="g.groupId" />
    }

    @if (g.invitationCode) {
      <section [class]="tarjeta + ' mt-5 flex flex-wrap items-center justify-between gap-4 p-5'" aria-label="Código de invitación">
        <div>
          <h2 class="mt-0 mb-1 font-display text-lg">Código de invitación</h2>
          <p class="m-0 text-sm text-kl-body">Compártelo para que los practicantes ingresen sin esperar aprobación.</p>
        </div>
        <div class="flex items-center gap-3 rounded-lg border border-dashed border-kl-accent-text/60 bg-kl-accent/10 px-4 py-2">
          <code class="text-sm tracking-widest">{{ g.invitationCode }}</code>
          <button type="button" class="cursor-pointer border-0 bg-transparent text-xs text-kl-accent-text" (click)="copiar(g.invitationCode)">
            <app-icon name="copy" />{{ copiado() ? 'Copiado' : 'Copiar' }}
          </button>
        </div>
      </section>
      @if (avisoCopia()) {
        <p role="status" class="mt-2 text-sm text-amber-300">{{ avisoCopia() }}</p>
      }
    }
  `,
})
export class GrupoResumen {
  readonly grupo = input.required<VistaGrupo>();
  /** Solo el coach dueño ve el resumen de desempeño (US-17). */
  readonly coach = input(false);

  protected readonly tarjeta = CLASE_TARJETA;
  protected readonly nivel = nivelTexto;
  protected readonly visibilidad = etiquetaVisibilidad;
  protected readonly etiqueta = etiquetaGrupo;
  protected readonly clase = claseGrupo;
  protected readonly copiado = signal(false);
  protected readonly avisoCopia = signal('');
  protected readonly cupo = computed(() => {
    const g = this.grupo();
    if (g.maxCapacity === null) return g.activeMembers === undefined ? 'Sin definir' : plural(g.activeMembers, 'integrante');
    return `${g.activeMembers ?? 0} / ${plural(g.maxCapacity, 'integrante')}`;
  });

  protected async copiar(codigo: string): Promise<void> {
    this.avisoCopia.set('');
    try {
      await navigator.clipboard.writeText(codigo);
      this.copiado.set(true);
      setTimeout(() => this.copiado.set(false), 2000);
    } catch {
      this.avisoCopia.set('No pudimos copiar el código. Selecciónalo y cópialo manualmente.');
    }
  }
}
