import { Icon } from '../../shared/icon/icon';
import { AsyncPipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { HomeApi } from '../../core/home-api';
import { ProfileApi } from '../../core/profile-api';
import { Session } from '../../core/session';
import { TeamApi, TeamCompetition } from '../../core/team-api';
import { AssignedProblem, CoachGroup, PractitionerGroup, TeamsApi } from '../../core/teams-api';
import { HeaderContext } from '../../shared/app-header/header-context';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { Loader } from '../../shared/loader/loader';
import { plural } from '../../shared/plural';
import { SiteFooter } from '../../shared/site-footer/site-footer';

interface ProblemaFila { nombre: string; detalle: string; id: number | null; estado: string; tono: string; }
interface CompetenciaFila { nombre: string; grupo: string; fecha: string; estado: string; }

const TONOS_PROBLEMA: Record<string, { texto: string; tono: string }> = {
  RESUELTO: { texto: 'Resuelto', tono: 'text-green-400 border-green-400/50 bg-green-400/10' },
  EN_PROGRESO: { texto: 'En curso', tono: 'text-indigo-300 border-indigo-300/50 bg-indigo-300/10' },
  PENDIENTE: { texto: 'Pendiente', tono: 'text-amber-300 border-amber-300/50 bg-amber-300/10' },
  SIN_INTENTOS: { texto: 'Sin iniciar', tono: 'text-kl-body border-kl-border-strong bg-white/5' },
};
const ESTADO_COMPETENCIA: Record<string, string> = { PROGRAMADA: 'Programada', EN_CURSO: 'En curso' };

@Component({
  selector: 'app-inicio-dashboard',
  imports: [Icon, 
    Loader,
    SiteFooter,
    AsyncPipe,
    NgTemplateOutlet,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatTooltipModule,
  ],
  templateUrl: './inicio-dashboard.html',
  styleUrl: './inicio-dashboard.css',
})
export class InicioDashboard {
  protected readonly session = inject(Session);
  private readonly api = inject(TeamsApi);
  private readonly teamApi = inject(TeamApi);
  private readonly homeApi = inject(HomeApi);
  private readonly profiles = inject(ProfileApi);
  private readonly headerContext = inject(HeaderContext);
  protected get nombre(): string { return this.session.demo() ? (this.coach ? 'Marco' : 'Camila') : this.session.account()?.email ?? 'Usuario'; }
  protected get iniciales(): string { return this.session.demo() ? (this.coach ? 'MP' : 'CR') : 'KL'; }
  protected readonly coach: boolean;
  protected readonly nuevo$;
  protected readonly ruta: string;
  protected readonly problemas: ProblemaFila[] = [
    {
      nombre: 'Suma de intervalos',
      detalle: 'Estructuras de datos · Codeforces',
      id: null as number | null,
      estado: 'Resuelto',
      tono: 'text-green-400 border-green-400/50 bg-green-400/10',
    },
    {
      nombre: 'Camino mínimo en grilla',
      detalle: 'Grafos · AtCoder',
      id: null as number | null,
      estado: 'En curso',
      tono: 'text-indigo-300 border-indigo-300/50 bg-indigo-300/10',
    },
    {
      nombre: 'Mochila con repeticiones',
      detalle: 'Programación dinámica · VJudge',
      id: null as number | null,
      estado: 'Vence mañana',
      tono: 'text-amber-300 border-amber-300/50 bg-amber-300/10',
    },
    {
      nombre: 'Divisores y primos',
      detalle: 'Teoría de números · Codeforces',
      id: null as number | null,
      estado: 'Sin iniciar',
      tono: 'text-kl-body border-kl-border-strong bg-white/5',
    },
  ];
  protected readonly solicitudes = [
    {
      iniciales: 'VN',
      nombre: 'Valeria Núñez',
      detalle: 'Solicita unirse a Equipo Alfa · Nivel Intermedio',
      fecha: '12 oct.',
    },
    {
      iniciales: 'SC',
      nombre: 'Sebastián Cruz',
      detalle: 'Solicita unirse a Equipo Alfa · Nivel Principiante',
      fecha: '11 oct.',
    },
    {
      iniciales: 'IM',
      nombre: 'Ítalo Mendoza',
      detalle: 'Solicita unirse a Equipo Beta · Nivel Avanzado',
      fecha: '9 oct.',
    },
  ];
  protected readonly competencias: CompetenciaFila[] = [
    { nombre: 'Simulacro semanal', grupo: 'Equipo Alfa', fecha: 'Sáb 1 nov · 7:00 p. m.', estado: 'Programada' },
    { nombre: 'Maratón interna UPC', grupo: 'Grafos y DP', fecha: 'Dom 9 nov · 9:00 a. m.', estado: 'Programada' },
    { nombre: 'Contest de práctica', grupo: 'Equipo Alfa', fecha: 'Sáb 15 nov · 7:00 p. m.', estado: 'Programada' },
  ];
  protected readonly temas: { nombre: string; valor: number }[];
  /** Real practitioner data; `null` while it loads. */
  protected readonly problemasReales = signal<ProblemaFila[] | null>(null);
  protected readonly temasReales = signal<{ nombre: string; valor: number }[] | null>(null);
  protected readonly competenciasReales = signal<CompetenciaFila[] | null>(null);
  protected readonly errorTemas = signal(false);
  protected readonly errorCompetencias = signal(false);
  protected readonly rating = computed(() => {
    const perfil = this.profiles.profile();
    return perfil?.role === 'PRACTICANTE' ? perfil.codeforcesRating : null;
  });
  /** A real account that has no groups yet: the dashboard greets it as new. */
  protected readonly sinActividadReal = computed(() =>
    !this.session.demo() && (this.coach ? this.misGrupos()?.length === 0 : this.misMembresias()?.length === 0));
  protected readonly temasVista = computed(() => (this.session.demo() ? this.temas : this.temasReales() ?? []));
  protected readonly competenciasVista = computed(() =>
    this.session.demo() ? this.competencias : this.competenciasReales() ?? []);
  protected readonly problemasVista = computed(() =>
    this.session.demo() ? this.problemas : this.problemasReales() ?? []);
  /** Weakest topic on screen, used by the reinforcement hint. */
  protected readonly temaDebil = computed(() =>
    [...this.temasVista()].sort((a, b) => a.valor - b.valor)[0]?.nombre ?? '');
  /** Grupos reales del coach; `null` mientras la petición está en curso. */
  protected readonly misGrupos = signal<CoachGroup[] | null>(null);
  /** Membresías reales del practicante. */
  protected readonly misMembresias = signal<PractitionerGroup[] | null>(null);
  protected readonly resueltos = signal<number | null>(null);
  protected readonly pendientesProblemas = signal<number | null>(null);
  protected readonly errorGrupos = signal(false);
  protected readonly errorProblemas = signal(false);
  /** Demo variant without activity (`?estado=nuevo`). */
  private readonly sinActividad;
  /** The coach demo teams listed on this screen; the demo tiles are derived from them. */
  private readonly equiposDemo = [
    { iniciales: 'EA', nombre: 'Equipo Alfa', integrantes: 14, cupo: 20, horario: 'Mar y jue 7:00 p. m.', pendientes: 2 },
    { iniciales: 'EB', nombre: 'Equipo Beta', integrantes: 10, cupo: 20, horario: 'Mié 6:00 p. m.', pendientes: 1 },
  ];
  protected readonly plural = plural;
  protected readonly solicitudesPendientes = computed(() =>
    (this.misGrupos() ?? []).reduce((total, grupo) => total + grupo.pendingRequests, 0),
  );

  /** True while the real teams or memberships have not arrived and nothing has failed. */
  protected get cargandoGrupos(): boolean {
    const datos = this.coach ? this.misGrupos() : this.misMembresias();
    return !this.session.demo() && !this.errorGrupos() && datos === null;
  }

  /** Pasos completados: cuenta y perfil siempre; grupo e integrantes según datos reales. */
  protected readonly pasosCompletados = computed(() => {
    if (this.coach) {
      const grupos = this.misGrupos() ?? [];
      const conGrupo = grupos.length > 0;
      const conIntegrantes = grupos.some((grupo) => grupo.activeMembers > 0);
      return 2 + (conGrupo ? 1 : 0) + (conIntegrantes ? 1 : 0);
    }

    const membresias = this.misMembresias() ?? [];
    const enGrupo = membresias.length > 0;
    const resolvio = (this.resueltos() ?? 0) > 0;
    return 2 + (enGrupo ? 1 : 0) + (resolvio ? 1 : 0);
  });

  protected readonly estadisticas = computed(() => {
    const demo = !!this.session.demo();
    const nuevo = demo && this.sinActividad();
    if (this.coach) {
      const grupos = demo
        ? nuevo ? [] : this.equiposDemo.map((e) => ({ activeMembers: e.integrantes, pendingRequests: e.pendientes }))
        : this.misGrupos();
      if (grupos === null) {
        const detalle = this.errorGrupos() ? 'No se pudo cargar' : 'Cargando…';
        return [
          { valor: '—', etiqueta: 'Equipos a cargo', detalle, vacio: '', icono: '2-imgIcon7', tono: 'text-kl-muted' },
          { valor: '—', etiqueta: 'Integrantes activos', detalle, vacio: '', icono: '2-imgIcon8', tono: 'text-kl-muted' },
          { valor: '—', etiqueta: 'Solicitudes pendientes', detalle, vacio: '', icono: '2-imgIcon9', tono: 'text-kl-muted' },
          { valor: '—', etiqueta: 'Competencias', detalle, vacio: '', icono: '2-imgIcon10', tono: 'text-kl-muted' },
        ];
      }
      const real = this.competenciasReales();
      const programadas = demo ? (nuevo ? 0 : this.competencias.length) : real?.length ?? 0;
      const integrantes = grupos.reduce((total, grupo) => total + grupo.activeMembers, 0);
      const pendientes = grupos.reduce((total, grupo) => total + grupo.pendingRequests, 0);
      return [
        {
          valor: String(grupos.length),
          etiqueta: 'Equipos a cargo',
          detalle: grupos.length ? 'Tus grupos de entrenamiento' : 'Crea tu primer grupo',
          vacio: 'Crea tu primer grupo',
          icono: '2-imgIcon7',
          tono: 'text-kl-muted',
        },
        {
          valor: String(integrantes),
          etiqueta: 'Integrantes activos',
          detalle: integrantes ? 'En todos tus grupos' : 'Aún no hay integrantes',
          vacio: 'Aún no hay integrantes',
          icono: '2-imgIcon8',
          tono: integrantes ? 'text-green-400' : 'text-kl-muted',
        },
        {
          valor: String(pendientes),
          etiqueta: 'Solicitudes pendientes',
          detalle: pendientes ? 'Requieren tu respuesta' : 'Todo al día',
          vacio: 'Todo al día',
          icono: '2-imgIcon9',
          tono: pendientes ? 'text-amber-300' : 'text-kl-muted',
        },
        {
          valor: !demo && real === null ? '—' : String(programadas),
          etiqueta: 'Competencias',
          detalle: !demo && real === null
            ? this.errorCompetencias() ? 'No se pudo cargar' : 'Cargando…'
            : programadas ? 'Programadas' : 'Ninguna programada',
          vacio: 'Ninguna programada',
          icono: '2-imgIcon10',
          tono: 'text-kl-muted',
        },
      ];
    }

    if (!demo) {
      const membresias = this.misMembresias();
      const sinGrupos = this.errorGrupos() ? 'No se pudo cargar' : 'Cargando…';
      const sinProblemas = this.errorGrupos() || this.errorProblemas() ? 'No se pudo cargar' : 'Cargando…';
      const enEspera = (membresias ?? []).filter((item) =>
        ['PENDIENTE', 'ACLARACION_SOLICITADA'].includes(item.membership.status),
      ).length;
      const activos = (membresias ?? []).filter(
        (item) => item.membership.status === 'ACTIVO',
      ).length;
      const resueltos = this.resueltos();
      const pendientes = this.pendientesProblemas();
      return [
        {
          valor: resueltos === null ? '—' : String(resueltos),
          etiqueta: 'Problemas resueltos',
          detalle: resueltos === null ? sinProblemas : 'En tus grupos',
          vacio: '',
          icono: '0-imgIcon6',
          tono: resueltos ? 'text-green-400' : 'text-kl-muted',
        },
        {
          valor: this.rating() === null ? '—' : String(this.rating()),
          etiqueta: 'Rating Codeforces',
          detalle: this.rating() === null ? 'Vincula tu cuenta en el perfil' : 'Desde tu perfil de Codeforces',
          vacio: '',
          icono: '0-imgIcon7',
          tono: 'text-kl-muted',
        },
        {
          valor: membresias === null ? '—' : String(membresias.length),
          etiqueta: 'Mis grupos',
          detalle:
            membresias === null
              ? sinGrupos
              : `${plural(activos, 'activo')} · ${plural(enEspera, 'pendiente')}`,
          vacio: '',
          icono: '0-imgIcon8',
          tono: 'text-kl-muted',
        },
        {
          valor: pendientes === null ? '—' : String(pendientes),
          etiqueta: 'Problemas pendientes',
          detalle: pendientes === null ? sinProblemas : 'Sin resolver',
          vacio: '',
          icono: '0-imgIcon9',
          tono: pendientes ? 'text-amber-300' : 'text-kl-muted',
        },
      ];
    }

    if (nuevo) {
      return [
        { valor: '0', etiqueta: 'Problemas resueltos', detalle: 'Empieza con tu primer problema', vacio: '', icono: '0-imgIcon6', tono: 'text-kl-muted' },
        { valor: '—', etiqueta: 'Rating Codeforces', detalle: 'Vincula tu cuenta en el perfil', vacio: '', icono: '0-imgIcon7', tono: 'text-kl-muted' },
        { valor: '0', etiqueta: 'Mis grupos', detalle: 'Únete a uno para entrenar', vacio: '', icono: '0-imgIcon8', tono: 'text-kl-muted' },
        { valor: '0', etiqueta: 'Problemas pendientes', detalle: 'Aún no tienes asignaciones', vacio: '', icono: '0-imgIcon9', tono: 'text-kl-muted' },
      ];
    }

    return [
      { valor: '569', etiqueta: 'Problemas resueltos', detalle: '+12 este mes', vacio: 'Empieza con tu primer problema', icono: '0-imgIcon6', tono: 'text-green-400' },
      { valor: '1984', etiqueta: 'Rating Codeforces', detalle: '+35 este mes', vacio: 'Vincula tu cuenta en el perfil', icono: '0-imgIcon7', tono: 'text-green-400' },
      { valor: '3', etiqueta: 'Mis grupos', detalle: '2 activos · 1 pendiente', vacio: 'Únete a uno para entrenar', icono: '0-imgIcon8', tono: 'text-kl-muted' },
      { valor: '6', etiqueta: 'Problemas pendientes', detalle: '1 vence mañana', vacio: 'Aún no tienes asignaciones', icono: '0-imgIcon9', tono: 'text-amber-300' },
    ];
  });

  protected readonly grupos = computed(() => {
    if (this.coach) {
      if (this.session.demo()) {
        return this.equiposDemo.map((equipo) => ({
          id: null,
          iniciales: equipo.iniciales,
          nombre: equipo.nombre,
          detalle: `${equipo.integrantes}/${equipo.cupo} integrantes · ${equipo.horario}`,
          estado: plural(equipo.pendientes, 'pendiente'),
        }));
      }
      return (this.misGrupos() ?? []).map((grupo) => ({
        id: grupo.groupId,
        iniciales: this.inicialesDe(grupo.name),
        nombre: grupo.name,
        detalle: `${grupo.activeMembers}/${grupo.maxCapacity ?? '—'} integrantes · ${grupo.sessionSchedule ?? 'horario por definir'}`,
        estado:
          grupo.status === 'BORRADOR'
            ? 'Borrador'
            : grupo.pendingRequests > 0
              ? plural(grupo.pendingRequests, 'pendiente')
              : 'Sin pendientes',
      }));
    }

    if (!this.session.demo()) {
      return (this.misMembresias() ?? []).map((item) => ({
        id: item.groupId,
        iniciales: this.inicialesDe(item.name),
        nombre: item.name,
        detalle: `${item.expectedLevel ?? 'Sin nivel'} · ${item.sessionSchedule ?? 'horario por definir'}`,
        estado: this.estadoMembresia(item.membership.status),
      }));
    }

    return [
      { id: null, iniciales: 'EA', nombre: 'Equipo Alfa', detalle: 'Intermedio', estado: 'Miembro' },
      { id: null, iniciales: 'GD', nombre: 'Grafos y DP', detalle: 'Avanzado', estado: 'Miembro' },
      { id: null, iniciales: 'SC', nombre: 'Sprint Coders', detalle: 'Todos los niveles', estado: 'Pendiente' },
    ];
  });

  protected readonly pasos;

  /** Gives the shared header this page's section jumps, identity and the demo activity toggle. */
  private publishHeaderContext(): void {
    const sections = [
      { label: this.coach ? 'Solicitudes pendientes' : 'Problemas para ti', fragment: 'problemas' },
      { label: 'Progreso por tema', fragment: 'progreso' },
      { label: 'Grupos', fragment: 'grupos' },
      { label: 'Competencias', fragment: 'competencias' },
    ];
    this.headerContext.sections.set(sections.map((s) => ({ ...s, path: this.ruta })));
    effect(() => {
      this.headerContext.userName.set(this.nombre);
      this.headerContext.userInitials.set(this.iniciales);
      const nuevo = this.sinActividad() || !this.session.demo();
      this.headerContext.userExtras.set([
        {
          label: nuevo ? 'Ver demo con actividad' : 'Ver demo sin actividad',
          path: this.ruta,
          queryParams: nuevo ? {} : { estado: 'nuevo' },
        },
      ]);
    });
    inject(DestroyRef).onDestroy(() => this.headerContext.clear());
  }

  constructor(route: ActivatedRoute) {
    this.coach = route.snapshot.data['coach'] === true;
    this.ruta = this.coach ? '/coach/inicio' : '/inicio';
    this.nuevo$ = route.queryParamMap.pipe(map((params) => !!this.session.demo() && params.get('estado') === 'nuevo'));
    this.sinActividad = toSignal(route.queryParamMap.pipe(map((params) => params.get('estado') === 'nuevo')), {
      initialValue: false,
    });
    this.publishHeaderContext();
    if (!this.session.demo()) this.cargar();
    this.temas = this.coach
      ? [
          { nombre: 'Teoría de números', valor: 22 },
          { nombre: 'Grafos', valor: 41 },
          { nombre: 'Programación dinámica', valor: 58 },
          { nombre: 'Búsqueda binaria', valor: 83 },
        ]
      : [
          { nombre: 'Búsqueda binaria', valor: 90 },
          { nombre: 'Programación dinámica', valor: 72 },
          { nombre: 'Grafos', valor: 58 },
          { nombre: 'Teoría de números', valor: 33 },
        ];
    this.pasos = [
      { nombre: 'Crea tu cuenta', detalle: 'Listo, ya estás dentro.' },
      {
        nombre: this.coach ? 'Completa tu perfil de coach' : 'Completa tu perfil',
        detalle: this.coach
          ? 'Tu especialidad y experiencia.'
          : 'Tus datos académicos y de plataformas.',
      },
      {
        nombre: this.coach ? 'Crea tu primer grupo' : 'Únete a un grupo',
        detalle: this.coach
          ? 'Define nivel, horario, cupo y visibilidad.'
          : 'Busca un grupo de tu nivel y envía tu solicitud.',
      },
      {
        nombre: this.coach ? 'Invita a practicantes' : 'Resuelve tu primer problema',
        detalle: this.coach
          ? 'Comparte el código y acepta solicitudes.'
          : 'Tu coach te asignará problemas para practicar.',
      },
    ];
  }

  /** Loads the real teams and, for practitioners, their assigned problems. Also used to retry. */
  protected cargar(): void {
    this.errorGrupos.set(false);
    this.errorProblemas.set(false);
    this.misGrupos.set(null);
    this.misMembresias.set(null);
    this.resueltos.set(null);
    this.pendientesProblemas.set(null);
    this.problemasReales.set(null);
    this.temasReales.set(null);
    this.competenciasReales.set(null);
    this.errorTemas.set(false);
    this.errorCompetencias.set(false);
    this.api.loadMine().subscribe({
      next: (mine) => {
        if (this.coach) {
          const grupos = mine.filter((g): g is CoachGroup => 'activeMembers' in g);
          this.misGrupos.set(grupos);
          this.cargarCompetencias(grupos.map((g) => ({ id: g.groupId, nombre: g.name })));
          return;
        }
        const membresias = mine.filter((m): m is PractitionerGroup => 'membership' in m);
        this.misMembresias.set(membresias);
        this.cargarProblemas(membresias);
        const activos = membresias.filter((item) => item.membership.status === 'ACTIVO');
        this.cargarTemas(activos.map((item) => item.groupId));
        this.cargarCompetencias(activos.map((item) => ({ id: item.groupId, nombre: item.name })));
      },
      error: () => this.errorGrupos.set(true),
    });
  }

  private inicialesDe(nombre: string): string {
    return nombre
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((palabra) => palabra[0]?.toUpperCase() ?? '')
      .join('');
  }

  private estadoMembresia(status: string): string {
    switch (status) {
      case 'ACTIVO':
        return 'Miembro';
      case 'PENDIENTE':
        return 'Pendiente';
      case 'ACLARACION_SOLICITADA':
        return 'Aclaración';
      case 'EXPULSADO':
        return 'Expulsado';
      case 'RECHAZADO':
        return 'Rechazado';
      default:
        return 'Retirado';
    }
  }

  /** Cuenta problemas resueltos y pendientes sumando los grupos activos del practicante. */
  private cargarProblemas(membresias: PractitionerGroup[]): void {
    const activos = membresias.filter((item) => item.membership.status === 'ACTIVO');

    if (activos.length === 0) {
      this.resueltos.set(0);
      this.pendientesProblemas.set(0);
      this.problemasReales.set([]);
      return;
    }

    forkJoin(activos.map((item) => this.api.assignedProblems(item.groupId))).subscribe({
      next: (results) => {
        const items = results.flatMap((result) => result.items);
        this.resueltos.set(items.filter((item) => item.status === 'RESUELTO').length);
        this.pendientesProblemas.set(items.filter((item) => item.status !== 'RESUELTO').length);
        this.problemasReales.set(this.filasDeProblemas(items));
      },
      error: () => this.errorProblemas.set(true),
    });
  }

  /** Unsolved problems first, at most four rows; each row opens its own detail. */
  private filasDeProblemas(items: AssignedProblem[]): ProblemaFila[] {
    const abiertos = items.filter((item) => item.status !== 'RESUELTO');
    const resueltos = items.filter((item) => item.status === 'RESUELTO');
    return [...abiertos, ...resueltos].slice(0, 4).map((item) => {
      const estado = TONOS_PROBLEMA[item.status ?? 'SIN_INTENTOS'] ?? TONOS_PROBLEMA['SIN_INTENTOS'];
      const tema = item.problem.topics[0];
      return {
        id: item.competitionProblemId,
        nombre: item.problem.title,
        detalle: [tema, item.problem.sourcePlatform].filter(Boolean).join(' · ') || item.competition.name,
        estado: estado.texto,
        tono: estado.tono,
      };
    });
  }

  /** Adds the topic progress of every active group; a group that fails is skipped unless all fail. */
  private cargarTemas(grupos: number[]): void {
    if (grupos.length === 0) {
      this.temasReales.set([]);
      return;
    }
    forkJoin(grupos.map((id) => this.homeApi.topicProgress(id).pipe(catchError(() => of(null))))).subscribe((results) => {
      const validos = results.filter((item) => item !== null);
      if (validos.length === 0) {
        this.errorTemas.set(true);
        return;
      }
      const porTema = new Map<number, { nombre: string; asignados: number; resueltos: number }>();
      for (const topic of validos.flatMap((item) => item.topics)) {
        const actual = porTema.get(topic.topicId) ?? { nombre: topic.topicName, asignados: 0, resueltos: 0 };
        actual.asignados += topic.assignedProblems;
        actual.resueltos += topic.solvedProblems;
        porTema.set(topic.topicId, actual);
      }
      this.temasReales.set(
        [...porTema.values()]
          .filter((tema) => tema.asignados > 0)
          .sort((a, b) => b.asignados - a.asignados)
          .slice(0, 4)
          .map((tema) => ({ nombre: tema.nombre, valor: Math.round((tema.resueltos / tema.asignados) * 100) }))
          .sort((a, b) => b.valor - a.valor),
      );
    });
  }

  /** Upcoming and running contests of the given groups, soonest first. */
  private cargarCompetencias(grupos: { id: number; nombre: string }[]): void {
    if (grupos.length === 0) {
      this.competenciasReales.set([]);
      return;
    }
    const peticiones: Observable<(TeamCompetition & { grupo: string })[] | null>[] = grupos.map((grupo) =>
      this.teamApi.competitions(grupo.id).pipe(
        map((items) => items.map((item) => ({ ...item, grupo: grupo.nombre }))),
        catchError(() => of(null)),
      ),
    );
    forkJoin(peticiones).subscribe((results) => {
      if (results.every((item) => item === null)) {
        this.errorCompetencias.set(true);
        return;
      }
      this.competenciasReales.set(
        results
          .flatMap((item) => item ?? [])
          .filter((item) => item.status !== 'FINALIZADA')
          .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
          .slice(0, 3)
          .map((item) => ({
            nombre: item.eventName,
            grupo: item.grupo,
            fecha: this.formatearFecha(item.startsAt),
            estado: ESTADO_COMPETENCIA[item.status] ?? item.status,
          })),
      );
    });
  }

  private formatearFecha(iso: string): string {
    const fecha = new Date(iso);
    return Number.isNaN(fecha.getTime())
      ? ''
      : new Intl.DateTimeFormat('es-PE', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(fecha);
  }
}
