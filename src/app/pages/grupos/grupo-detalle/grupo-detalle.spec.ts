import { TestBed } from '@angular/core/testing';
import { provideHttpClient, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { Session } from '../../../core/session';
import { TeamApi } from '../../../core/team-api';
import { TeamsApi } from '../../../core/teams-api';
import { GroupHubApi } from '../../../core/group-hub-api';
import { GrupoDetalle } from './grupo-detalle';
import { pestanasPara, tabDesdeParametro } from './pestanas';

const base = {
  description: 'Grafos y DP',
  expectedLevel: 'INTERMEDIO',
  maxCapacity: 15,
  sessionSchedule: 'Mar y jue',
  visibility: 'PUBLICO',
  status: 'ACTIVO',
  activeMembers: 3,
};
const membership = (status: string, membershipId = 11) => ({
  membershipId, status, teamRole: 'MIEMBRO', joinedAt: null, leftAt: null, clarification: null,
});
const MIEMBROS = [
  { membershipId: 10, userId: 1, fullName: 'Ana Quispe', codeforcesHandle: 'anaq', acceptedProblems: 8, position: 1, joinedAt: null },
  { membershipId: 11, userId: 2, fullName: 'Luis Ramos', codeforcesHandle: null, acceptedProblems: 3, position: 2, joinedAt: null },
];

class TeamsStub {
  datos: unknown[] = [];
  readonly mine = signal<unknown[]>([]);
  catalogo: unknown[] = [{ ...base, groupId: 7, name: 'Grafos Avanzados' }];
  members: () => Observable<unknown> = () => of(MIEMBROS);
  join: () => Observable<unknown> = () => of({ message: 'Solicitud enviada', membershipId: 1, groupId: 7, status: 'PENDIENTE' });
  readonly requests = signal<unknown[]>([]);
  readonly calls = { join: 0, leave: 0, archive: 0, update: [] as unknown[], loadRequests: [] as unknown[] };
  leave: () => Observable<unknown> = () => {
    this.calls.leave++;
    return of({ status: 'RETIRADO' });
  };
  archive: () => Observable<unknown> = () => {
    this.calls.archive++;
    return of({ status: 'ARCHIVADO' });
  };
  update(groupId: number, body: unknown) {
    this.calls.update.push([groupId, body]);
    return of({ status: 'ACTIVO' });
  }
  loadRequests(groupId: number, status: string) {
    this.calls.loadRequests.push([groupId, status]);
    return of([]);
  }
  loadMine() {
    this.mine.set(this.datos);
    return of(this.datos);
  }
  loadGroups() { return of(this.catalogo); }
  asignados: unknown[] = [];
  assignedProblems() { return of({ teamId: 7, total: this.asignados.length, items: this.asignados }); }
  respondClarification() { return of({}); }
}

function setup(role: 'COACH' | 'PRACTICANTE', mine: unknown[], tab: string | null = null, configurar?: (stub: TeamsStub) => void) {
  const stub = new TeamsStub();
  stub.datos = mine;
  configurar?.(stub);
  const params = new BehaviorSubject(convertToParamMap(tab ? { tab } : {}));
  TestBed.configureTestingModule({
    imports: [GrupoDetalle],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: TeamsApi, useValue: stub },
      { provide: GroupHubApi, useValue: stub },
      { provide: TeamApi, useValue: { competitions: () => of([]), topics: () => of({ activeMembers: 0, topics: [] }) } },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ id: '7' }), queryParamMap: params.value }, queryParamMap: params },
      },
    ],
  });
  TestBed.inject(Session).startDemo(role);
  return { stub, params, fixture: TestBed.createComponent(GrupoDetalle) };
}

async function settle(fixture: { detectChanges(): void; whenStable(): Promise<unknown> }) {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

const MIEMBRO = [{ ...base, groupId: 7, name: 'Grafos Avanzados', membership: membership('ACTIVO') }];
const COACH_PROPIO = [{ ...base, groupId: 7, name: 'Grafos Avanzados', invitationCode: 'A1B2C3D4E5F6', pendingRequests: 2 }];

const etiquetas = (root: HTMLElement) => [...root.querySelectorAll('nav[aria-label="Secciones del grupo"] a')].map((a) => a.textContent?.trim());

describe('Pestañas del grupo', () => {
  it('el visitante no ve pestañas y el integrante no ve las del coach', () => {
    expect(pestanasPara('visitante')).toEqual([]);
    expect(pestanasPara('miembro').map((p) => p.id)).toEqual(['resumen', 'problemas', 'integrantes', 'concursos', 'progreso']);
    expect(pestanasPara('propio').map((p) => p.id)).toContain('gestion');
    expect(tabDesdeParametro('gestion', 'miembro')).toBe('resumen');
    expect(tabDesdeParametro('solicitudes', 'propio')).toBe('solicitudes');
    expect(tabDesdeParametro('nada', 'propio')).toBe('resumen');
  });
});

describe('Hub del grupo (/grupos/:id)', () => {
  it('el practicante integrante ve las pestañas compartidas y no las del coach', async () => {
    const { fixture } = setup('PRACTICANTE', MIEMBRO);
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('h1')?.textContent).toContain('Grafos Avanzados');
    expect(etiquetas(root)).toEqual(['Resumen', 'Problemas', 'Integrantes', 'Concursos', 'Progreso']);
    expect(root.textContent).toContain('Acerca del grupo');
    expect(root.textContent).not.toContain('Código de invitación');
  });

  it('el coach dueño ve además Solicitudes y Gestión, y el código de invitación', async () => {
    const { fixture } = setup('COACH', COACH_PROPIO);
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(etiquetas(root)).toEqual(['Resumen', 'Problemas', 'Integrantes', 'Concursos', 'Progreso', 'Solicitudes', 'Gestión']);
    expect(root.textContent).toContain('A1B2C3D4E5F6');
  });

  it('abre la pestaña indicada en ?tab= (enlace directo)', async () => {
    const { fixture } = setup('PRACTICANTE', MIEMBRO, 'integrantes');
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-grupo-integrantes')).not.toBeNull();
    expect(root.querySelector('app-grupo-resumen')).toBeNull();
  });

  it('Integrantes muestra posición, nombre, usuario de Codeforces y resueltos, resalta al usuario y no muestra correos', async () => {
    const { fixture } = setup('PRACTICANTE', MIEMBRO, 'integrantes');
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    const filas = [...root.querySelectorAll('ol li')];
    expect(filas.length).toBe(2);
    expect(filas[0].textContent).toContain('1');
    expect(filas[0].textContent).toContain('Ana Quispe');
    expect(filas[0].textContent).toContain('8');
    const enlace = filas[0].querySelector('a') as HTMLAnchorElement;
    expect(enlace.getAttribute('href')).toBe('https://codeforces.com/profile/anaq');
    expect(enlace.target).toBe('_blank');
    expect(filas[1].textContent).toContain('Sin Codeforces');
    expect(filas[1].textContent).toContain('Tú');
    expect(filas[0].textContent).not.toContain('Tú');
    expect(root.textContent).not.toContain('@');
  });

  const enlace = (root: HTMLElement, texto: string) =>
    [...root.querySelectorAll('a')].find((a) => a.textContent?.includes(texto))?.getAttribute('href');

  it.each([
    ['PRACTICANTE', MIEMBRO, '/ranking'],
    ['COACH', COACH_PROPIO, '/coach/ranking'],
  ] as const)('Integrantes enlaza al ranking completo para %s', async (rol, mine, destino) => {
    const { fixture } = setup(rol, mine, 'integrantes');
    await settle(fixture);
    expect(enlace(fixture.nativeElement, 'Ver ranking completo')).toMatch(new RegExp(`^${destino}\\?teamId=\\d+$`));
  });

  it('Progreso enlaza al progreso por tema preseleccionando el grupo (practicante)', async () => {
    const { fixture } = setup('PRACTICANTE', MIEMBRO, 'progreso');
    await settle(fixture);
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/analytics/teams/7/progress/me/topics')).flush({
      teamId: 7, membershipId: 1, userId: 1, assignedProblems: 0, solvedProblems: 0, unclassifiedProblems: 0,
      reinforcementCriterion: 'x', topics: [],
    });
    await settle(fixture);
    expect(enlace(fixture.nativeElement, 'Ver progreso por tema')).toMatch(/^\/progreso\?equipo=\d+$/);
  });

  it('Progreso enlaza al rendimiento del grupo y Concursos a los resultados oficiales (coach)', async () => {
    const progreso = setup('COACH', COACH_PROPIO, 'progreso');
    await settle(progreso.fixture);
    expect(enlace(progreso.fixture.nativeElement, 'Ver rendimiento del grupo')).toMatch(/^\/coach\/rendimiento\?teamId=\d+$/);
    TestBed.resetTestingModule();
    const concursos = setup('COACH', COACH_PROPIO, 'concursos');
    await settle(concursos.fixture);
    expect(enlace(concursos.fixture.nativeElement, 'Resultados oficiales')).toMatch(/^\/coach\/competencias\?teamId=\d+$/);
  });

  it('Problemas usa filas compartidas: toda la fila abre el detalle y Codeforces es un enlace aparte', async () => {
    const { fixture } = setup('PRACTICANTE', MIEMBRO, 'problemas', (stub) => {
      stub.asignados = [
        {
          competitionProblemId: 31, letter: 'A', score: 100, assignedAt: '2026-01-01', status: null, attemptCount: null,
          problem: { id: 1, title: 'Camino mínimo', url: 'https://codeforces.com/problemset/problem/1/A', sourcePlatform: 'CODEFORCES', sourceCode: '1A', difficultyRating: '1200', topics: ['grafos'] },
          competition: { id: 9, name: 'Ronda 1', status: 'EN_CURSO', startsAt: null, endsAt: null },
        },
      ];
    });
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    const filas = root.querySelectorAll('ul.kl-rows > li.kl-row');
    expect(filas.length).toBe(1);
    const enlaceFila = filas[0].querySelector('a.kl-row-link') as HTMLAnchorElement;
    expect(enlaceFila.getAttribute('href')).toBe('/practicante/problemas-asignados/detalle/31?teamId=7');
    expect(enlaceFila.textContent).toContain('Camino mínimo');
    const externo = filas[0].querySelector('a.kl-row-action') as HTMLAnchorElement;
    expect(externo.getAttribute('href')).toBe('https://codeforces.com/problemset/problem/1/A');
    expect(externo.target).toBe('_blank');
    expect(filas[0].querySelectorAll('a.kl-row-link').length).toBe(1);
    expect(filas[0].querySelector('.kl-num')?.textContent).toContain('1200');
  });

  it('Integrantes muestra un error amable con reintento cuando el ranking falla', async () => {
    const { stub, fixture } = setup('PRACTICANTE', MIEMBRO, 'integrantes');
    let fallos = 1;
    stub.members = () => (fallos-- > 0 ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(MIEMBROS));
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('No pudimos calcular el ranking');
    ([...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar')) as HTMLButtonElement).click();
    await settle(fixture);
    expect(root.textContent).toContain('Ana Quispe');
  });

  it('quien no es integrante ve la invitación a unirse en vez de un 403 y puede unirse', async () => {
    const { stub, fixture } = setup('PRACTICANTE', []);
    stub.join = () => {
      stub.calls.join++;
      return of({ message: 'Solicitud enviada', membershipId: 1, groupId: 7, status: 'PENDIENTE' });
    };
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Todavía no eres integrante de este grupo');
    expect(etiquetas(root)).toEqual([]);
    expect(root.querySelector('app-grupo-integrantes')).toBeNull();
    const unirme = [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Unirme al grupo')) as HTMLButtonElement;
    unirme.click();
    await settle(fixture);
    expect(stub.calls.join).toBe(1);
  });

  it('no ofrece unirse a un grupo lleno', async () => {
    const lleno = setup('PRACTICANTE', [], null, (stub) => {
      stub.catalogo = [{ ...base, groupId: 7, name: 'Grafos Avanzados', activeMembers: 15 }];
    });
    await settle(lleno.fixture);
    const botonLleno = [...(lleno.fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((b) => b.textContent?.includes('Grupo lleno')) as HTMLButtonElement;
    expect(botonLleno.disabled).toBe(true);
  });

  it('un error al unirse conserva el mensaje del backend', async () => {
    const { stub, fixture } = setup('PRACTICANTE', []);
    stub.join = () => throwError(() => new HttpErrorResponse({ status: 403, error: { message: 'Fuiste expulsado de este grupo', code: 'MEMBER_EXPELLED' } }));
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    ([...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Unirme al grupo')) as HTMLButtonElement).click();
    await settle(fixture);
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('Fuiste expulsado de este grupo');
  });

  it('un coach que no es dueño del grupo solo ve la ficha y un aviso', async () => {
    const { fixture } = setup('COACH', []);
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('pertenece a otro coach');
    expect(etiquetas(root)).toEqual([]);
  });

  it('un grupo inexistente muestra el error con enlace a Explorar', async () => {
    const { fixture } = setup('PRACTICANTE', [], null, (stub) => {
      stub.catalogo = [];
    });
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('no existe o no está publicado');
    expect(root.querySelector('a[href="/grupos"]')).not.toBeNull();
  });

  it('el coach ve Solicitudes preseleccionadas para este grupo, sin selector ni encabezado propio', async () => {
    const { stub, fixture } = setup('COACH', COACH_PROPIO, 'solicitudes');
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    expect(stub.calls.loadRequests).toEqual([[7, 'PENDIENTE']]);
    expect(root.querySelector('app-solicitudes-grupo')).not.toBeNull();
    expect(root.textContent).not.toContain('Solicitudes de ingreso');
    expect(root.querySelectorAll('main').length).toBe(1);
  });

  it('Gestión edita el grupo publicado con PATCH y valida el cupo contra los integrantes', async () => {
    const { stub, fixture } = setup('COACH', COACH_PROPIO, 'gestion');
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    const cupo = root.querySelector('input[formcontrolname="maxCapacity"]') as HTMLInputElement;
    const nombre = root.querySelector('input[formcontrolname="name"]') as HTMLInputElement;
    const guardar = () => (root.querySelector('button[type="submit"]') as HTMLButtonElement).click();

    cupo.value = '2';
    cupo.dispatchEvent(new Event('input'));
    guardar();
    await settle(fixture);
    expect(stub.calls.update).toEqual([]);

    cupo.value = '20';
    cupo.dispatchEvent(new Event('input'));
    nombre.value = 'Grafos Pro';
    nombre.dispatchEvent(new Event('input'));
    guardar();
    await settle(fixture);
    expect(stub.calls.update).toEqual([[7, {
      name: 'Grafos Pro', description: 'Grafos y DP', expectedLevel: 'INTERMEDIO',
      sessionSchedule: 'Mar y jue', maxCapacity: 20, visibility: 'PUBLICO',
    }]]);
    expect(root.textContent).toContain('Guardamos los cambios');
  });

  it('archivar pide confirmación y solo entonces llama al endpoint', async () => {
    const { stub, fixture } = setup('COACH', COACH_PROPIO, 'gestion');
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    const boton = (texto: string) => [...root.querySelectorAll('button')].find((b) => b.textContent?.trim().includes(texto)) as HTMLButtonElement;
    boton('Archivar grupo').click();
    await settle(fixture);
    expect(root.querySelector('[role="alertdialog"]')).not.toBeNull();
    expect(stub.calls.archive).toBe(0);
    boton('Cancelar').click();
    await settle(fixture);
    expect(root.querySelector('[role="alertdialog"]')).toBeNull();

    boton('Archivar grupo').click();
    await settle(fixture);
    (root.querySelector('[role="alertdialog"] button.bg-red-600') as HTMLButtonElement).click();
    await settle(fixture);
    expect(stub.calls.archive).toBe(1);
  });

  it('el practicante integrante sale del grupo tras confirmar y vuelve a Mis grupos', async () => {
    const { stub, fixture } = setup('PRACTICANTE', MIEMBRO);
    await settle(fixture);
    const root = fixture.nativeElement as HTMLElement;
    const salir = [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Salir del grupo')) as HTMLButtonElement;
    salir.click();
    await settle(fixture);
    expect(stub.calls.leave).toBe(0);
    (root.querySelector('[role="alertdialog"] button.bg-red-600') as HTMLButtonElement).click();
    await settle(fixture);
    expect(stub.calls.leave).toBe(1);
  });

  it('el coach no ve «Salir del grupo» y el practicante no ve Gestión', async () => {
    const coach = setup('COACH', COACH_PROPIO);
    await settle(coach.fixture);
    expect((coach.fixture.nativeElement as HTMLElement).textContent).not.toContain('Salir del grupo');
    TestBed.resetTestingModule();
    const practicante = setup('PRACTICANTE', MIEMBRO, 'gestion');
    await settle(practicante.fixture);
    const root = practicante.fixture.nativeElement as HTMLElement;
    expect(root.querySelector('app-grupo-gestion')).toBeNull();
    expect(root.textContent).toContain('Salir del grupo');
  });
});
