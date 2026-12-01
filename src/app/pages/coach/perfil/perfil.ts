import { Icon } from '../../../shared/icon/icon';
import { AsyncPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { Session } from '../../../core/session';
import { ProfileApi } from '../../../core/profile-api';
import { profileIdentity } from '../../../core/profile-identity';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import {
  EQUIPOS_COACH_DEMO,
  ESTADISTICAS_COACH_DEMO,
  PERFIL_COACH_DEMO,
  crearSolicitudesDemo,
} from '../../../data/perfil-coach-demo';
import { EstadoSolicitud, SolicitudIngreso } from '../../../models/perfil-coach';
import { plural } from '../../../shared/plural';
import { CoachGroup, TeamsApi } from '../../../core/teams-api';
import { Loader } from '../../../shared/loader/loader';
import { iniciales } from '../../grupos/mis-grupos/presentacion';

type Pestania = 'info' | 'solicitudes';

interface Vista {
  readonly pestania: Pestania;
  readonly estado: string | null;
}

interface FilaPestania {
  readonly id: Pestania;
  readonly etiqueta: string;
  readonly iconoActivo: string;
  readonly iconoInactivo: string;
}

const PESTANIAS: readonly Pestania[] = ['info', 'solicitudes'];

@Component({
  selector: 'app-coach-perfil',
  imports: [Icon, 
    Loader,
    AsyncPipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatChipsModule,
    MatFormFieldModule,
    MatSelectModule,
  ],
  templateUrl: './perfil.html',
  styleUrl: './perfil.css',
})
export class CoachPerfil {
  protected readonly session = inject(Session);
  private readonly profiles = inject(ProfileApi);
  private readonly teamsApi = inject(TeamsApi);
  /** Real teams of the signed-in coach; null until the server answers. */
  protected readonly equiposReales = signal<CoachGroup[] | null>(null);
  protected readonly errorEquipos = signal(false);
  constructor() {
    if (this.session.demo()) return;
    this.cargarEquipos();
  }
  protected cargarEquipos(): void {
    this.errorEquipos.set(false);
    this.teamsApi.loadMine().subscribe({
      next: (teams) => this.equiposReales.set(teams.filter((team): team is CoachGroup => !('membership' in team))),
      error: () => this.errorEquipos.set(true),
    });
  }
  protected equiposConSolicitudes(): CoachGroup[] {
    return (this.equiposReales() ?? []).filter((team) => team.pendingRequests > 0);
  }
  protected textoSolicitudes(cantidad: number): string {
    return plural(cantidad, 'solicitud pendiente', 'solicitudes pendientes');
  }
  private readonly ruta = inject(ActivatedRoute);

  /** `?tab=info|solicitudes` elige la pestaña; `?estado=vacio|actualizado` elige la variante. */
  protected readonly vista$ = this.ruta.queryParamMap.pipe(
    map((params): Vista => {
      const tab = params.get('tab');
      return {
        pestania: PESTANIAS.find((p) => p === tab) ?? 'info',
        estado: this.session.demo() ? params.get('estado') :
          params.get('estado') === 'actualizado' && this.profiles.message() ? 'actualizado' : 'vacio',
      };
    }),
  );

  protected readonly pestanias: readonly FilaPestania[] = [
    {
      id: 'info',
      etiqueta: 'Información personal',
      iconoActivo: 'images/perfil-coach/user-20-active.svg',
      iconoInactivo: 'images/perfil-coach/user-20-muted.svg',
    },
    {
      id: 'solicitudes',
      etiqueta: 'Solicitudes',
      iconoActivo: 'images/perfil-coach/users-20-active.svg',
      iconoInactivo: 'images/perfil-coach/users-20-muted.svg',
    },
  ];


  protected get perfil() {
    if (this.session.demo()) return { ...PERFIL_COACH_DEMO, email: 'coach@example.invalid' };
    const p = this.profiles.profile();
    const identity = profileIdentity(p?.fullName, p?.email ?? '', 'Coach');
    return { iniciales: identity.initials, nombre: identity.name, email: identity.email, usuario: '', rol: 'Coach',
      especialidad: p?.role === 'COACH' ? p.especialidadPrincipal : '',
      organizacion: p?.role === 'COACH' ? p.organizacionClub ?? '' : '',
      anios: p?.role === 'COACH' ? p.aniosExperiencia : 0,
      presentacion: p?.role === 'COACH' ? p.presentacion ?? '' : '' };
  }
  protected get equipos(): readonly { nombre: string; iniciales: string; integrantes: number; capacidad: number | null; horario: string | null }[] {
    if (this.session.demo()) return EQUIPOS_COACH_DEMO;
    return (this.equiposReales() ?? []).map((team) => ({
      nombre: team.name, iniciales: iniciales(team.name), integrantes: team.activeMembers,
      capacidad: team.maxCapacity, horario: team.sessionSchedule,
    }));
  }
  private total(valor: (team: CoachGroup) => number): number | string {
    const teams = this.equiposReales();
    return teams ? teams.reduce((suma, team) => suma + valor(team), 0) : '—';
  }
  protected readonly solicitudes: SolicitudIngreso[] = this.session.demo() ? crearSolicitudesDemo() : [];
  protected readonly filtros = ['Pendientes', 'Todas', 'Grupo Alfa', 'Grupo Beta'];

  protected get datosPerfil() { return [
    {
      icono: 'images/perfil-coach/chart-18.svg',
      texto: `Especialidad: ${this.perfil.especialidad}`,
    },
    { icono: 'images/perfil-coach/building-18.svg', texto: this.perfil.organizacion },
    {
      icono: 'images/perfil-coach/trophy-18.svg',
      texto: `${plural(this.perfil.anios, 'año')} de experiencia entrenando`,
    },
  ].filter((dato) => dato.texto); }

  protected readonly formFiltros = new FormGroup({
    filtro: new FormControl('Pendientes', { nonNullable: true }),
  });


  protected pendientes(): number {
    return this.solicitudes.filter((s) => s.estado === 'pendiente').length;
  }

  protected estadisticas() {
    return [
      {
        valor: this.session.demo() ? this.equipos.length : this.total(() => 1),
        etiqueta: 'Grupos a cargo',
        icono: 'images/perfil-coach/stat-teams-24.svg',
        fondo: 'bg-[rgba(167,139,250,0.14)]',
      },
      {
        valor: this.session.demo() ? ESTADISTICAS_COACH_DEMO.integrantesActivos : this.total((team) => team.activeMembers),
        etiqueta: 'Integrantes activos',
        icono: 'images/perfil-coach/stat-members-24.svg',
        fondo: 'bg-[rgba(74,222,128,0.14)]',
      },
      {
        valor: this.session.demo() ? this.pendientes() : this.total((team) => team.pendingRequests),
        etiqueta: 'Solicitudes pendientes',
        icono: 'images/perfil-coach/stat-pending-24.svg',
        fondo: 'bg-[rgba(251,191,36,0.14)]',
      },
    ];
  }

  protected resolver(solicitud: SolicitudIngreso, estado: Exclude<EstadoSolicitud, 'pendiente'>) {
    solicitud.estado = estado;
  }
}
