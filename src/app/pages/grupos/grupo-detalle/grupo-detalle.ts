import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatTabsModule } from '@angular/material/tabs';
import { map } from 'rxjs';
import { apiError } from '../../../core/api';
import { GroupHubApi } from '../../../core/group-hub-api';
import { Session } from '../../../core/session';
import {
  CoachGroup,
  MembershipStatus,
  PractitionerGroup,
  StudyGroupSummary,
  TeamsApi,
} from '../../../core/teams-api';
import { Icon } from '../../../shared/icon/icon';
import { Loader } from '../../../shared/loader/loader';
import { plural } from '../../../shared/plural';
import { TONOS, claseGrupo, etiquetaGrupo, etiquetaMembresia, iniciales, nivelTexto } from '../mis-grupos/presentacion';
import { ConfirmarAccion } from '../confirmar-accion';
import { SolicitudesGrupo } from '../solicitudes-grupo/solicitudes-grupo';
import { GrupoConcursos } from './grupo-concursos';
import { GrupoGestion } from './grupo-gestion';
import { GrupoIntegrantes } from './grupo-integrantes';
import { GrupoProblemas } from './grupo-problemas';
import { GrupoProgreso } from './grupo-progreso';
import { GrupoResumen } from './grupo-resumen';
import { Acceso, VistaGrupo, etiquetaVisibilidad, pestanasPara, tabDesdeParametro } from './pestanas';

/**
 * `/grupos/:id` para ambos roles: una sola página del grupo con pestañas (Resumen, Problemas,
 * Integrantes, Concursos y Progreso). Quien no es integrante ve una invitación a unirse.
 */
@Component({
  selector: 'app-grupo-detalle',
  imports: [
    Icon,
    Loader,
    RouterLink,
    MatButtonModule,
    MatTabsModule,
    ConfirmarAccion,
    GrupoConcursos,
    GrupoGestion,
    GrupoIntegrantes,
    GrupoProblemas,
    GrupoProgreso,
    GrupoResumen,
    SolicitudesGrupo,
  ],
  templateUrl: './grupo-detalle.html',
  styleUrl: './grupo-detalle.css',
})
export class GrupoDetalle {
  private readonly api = inject(TeamsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly hub = inject(GroupHubApi);
  private readonly router = inject(Router);
  private readonly session = inject(Session);

  protected readonly id = Number(this.route.snapshot.paramMap.get('id'));
  protected readonly coach = computed(
    () => (this.session.demo() ?? this.session.account()?.role) === 'COACH',
  );

  protected readonly grupo = signal<VistaGrupo | null>(null);
  protected readonly acceso = signal<Acceso>('visitante');
  /** Membresía del practicante en este grupo (cualquier estado), para el visitante y para resaltar su fila. */
  protected readonly membresia = signal<PractitionerGroup['membership'] | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');

  protected readonly pestanas = computed(() => pestanasPara(this.acceso()));
  private readonly tabParametro = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('tab'))),
    { initialValue: this.route.snapshot.queryParamMap.get('tab') },
  );
  protected readonly tab = computed(() => tabDesdeParametro(this.tabParametro(), this.acceso()));

  protected readonly tono = TONOS[Math.abs(this.id) % TONOS.length];
  protected readonly nivelTexto = nivelTexto;
  protected readonly etiquetaGrupo = etiquetaGrupo;
  protected readonly claseGrupo = claseGrupo;
  protected readonly etiquetaVisibilidad = etiquetaVisibilidad;
  protected readonly iniciales = iniciales;
  protected readonly plural = plural;

  /** Texto del estado de la solicitud del visitante, si ya tiene una. */
  protected readonly estadoVisitante = computed(() => {
    const estado: MembershipStatus | undefined = this.membresia()?.status;
    return estado ? etiquetaMembresia(estado) : null;
  });

  protected readonly cupoTexto = computed(() => {
    const grupo = this.grupo();
    if (!grupo) return '';
    const activos = grupo.activeMembers;
    if (grupo.maxCapacity === null) return activos === undefined ? 'Cupo sin definir' : plural(activos, 'integrante');
    return `${activos ?? 0} / ${plural(grupo.maxCapacity, 'integrante')}`;
  });

  protected readonly lleno = computed(() => {
    const grupo = this.grupo();
    return !!grupo && grupo.maxCapacity !== null && (grupo.activeMembers ?? 0) >= grupo.maxCapacity;
  });

  /** Aviso de la invitación a unirse (resultado o error de `POST /teams/{id}/join`). */
  protected readonly unirseAviso = signal<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  protected readonly uniendose = signal(false);

  /** «Salir del grupo» (practicante integrante), con confirmación previa. */
  protected readonly confirmandoSalida = signal(false);
  protected readonly saliendo = signal(false);
  protected readonly errorSalida = signal('');

  constructor() {
    this.cargar();
  }

  /** Vuelve a leer el grupo sin mostrar el estado de carga (tras editar o archivar). */
  protected actualizar(): void {
    this.api.loadMine().subscribe({ next: (mine) => this.resolver(mine) });
  }

  protected cancelarSalida(): void {
    this.confirmandoSalida.set(false);
    this.errorSalida.set('');
  }

  protected salir(): void {
    if (this.saliendo()) return;
    this.saliendo.set(true);
    this.errorSalida.set('');
    this.hub.leave(this.id).subscribe({
      next: () => {
        this.saliendo.set(false);
        this.confirmandoSalida.set(false);
        void this.router.navigate(['/grupos'], { queryParams: { tab: 'mis-grupos' } });
      },
      error: (error: unknown) => {
        this.saliendo.set(false);
        this.errorSalida.set(apiError(error));
      },
    });
  }

  protected cargar(): void {
    this.cargando.set(true);
    this.error.set('');
    this.api.loadMine().subscribe({
      next: (mine) => this.resolver(mine),
      // Sin las membresías no sabemos qué ve la persona: se trata como visitante del catálogo.
      error: () => this.resolver([]),
    });
  }

  private resolver(mine: (CoachGroup | PractitionerGroup)[]): void {
    const propio = mine.find((item): item is CoachGroup => 'activeMembers' in item && item.groupId === this.id);
    if (propio && this.coach()) {
      if (propio.status === 'BORRADOR') {
        void this.router.navigate(['/coach/grupos/crear'], { queryParams: { borrador: this.id }, replaceUrl: true });
        return;
      }
      this.acceso.set('propio');
      this.grupo.set(propio);
      this.cargando.set(false);
      return;
    }

    const membresia = mine.find((item): item is PractitionerGroup => 'membership' in item && item.groupId === this.id);
    if (membresia) {
      this.membresia.set(membresia.membership);
      if (membresia.membership.status === 'ACTIVO') {
        this.acceso.set('miembro');
        this.grupo.set(membresia);
        this.cargando.set(false);
        return;
      }
    }
    this.cargarDelCatalogo();
  }

  private cargarDelCatalogo(): void {
    this.api.loadGroups().subscribe({
      next: (groups) => {
        const grupo = groups.find((item: StudyGroupSummary) => item.groupId === this.id);
        if (!grupo) {
          this.error.set('El grupo no existe o no está publicado.');
        } else {
          this.acceso.set('visitante');
          this.grupo.set(grupo);
        }
        this.cargando.set(false);
      },
      error: (error: unknown) => {
        this.error.set(apiError(error));
        this.cargando.set(false);
      },
    });
  }

  /** Ingreso directo desde la invitación; el backend decide si es inmediato o queda pendiente. */
  protected unirse(): void {
    if (this.uniendose()) return;
    this.uniendose.set(true);
    this.unirseAviso.set(null);
    this.api.join(this.id).subscribe({
      next: (respuesta) => {
        this.uniendose.set(false);
        if (respuesta.status === 'ACTIVO') {
          this.cargar();
        } else {
          this.unirseAviso.set({ tipo: 'ok', texto: respuesta.message });
          this.cargar();
        }
      },
      error: (error: unknown) => {
        this.uniendose.set(false);
        this.unirseAviso.set({ tipo: 'error', texto: apiError(error) });
      },
    });
  }
}
