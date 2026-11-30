import { TestBed } from '@angular/core/testing';
import { provideHttpClient, HttpErrorResponse } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, Observable, of, throwError } from 'rxjs';
import { Session } from '../../../core/session';
import { TeamApi } from '../../../core/team-api';
import { TeamsApi } from '../../../core/teams-api';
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
  mine: unknown[] = [];
  catalogo: unknown[] = [{ ...base, groupId: 7, name: 'Grafos Avanzados' }];
  members: () => Observable<unknown> = () => of(MIEMBROS);
  join: () => Observable<unknown> = () => of({ message: 'Solicitud enviada', membershipId: 1, groupId: 7, status: 'PENDIENTE' });
  readonly calls = { join: 0 };
  loadMine() { return of(this.mine); }
  loadGroups() { return of(this.catalogo); }
  assignedProblems() { return of({ teamId: 7, total: 0, items: [] }); }
  respondClarification() { return of({}); }
}

function setup(role: 'COACH' | 'PRACTICANTE', mine: unknown[], tab: string | null = null, configurar?: (stub: TeamsStub) => void) {
  const stub = new TeamsStub();
  stub.mine = mine;
  configurar?.(stub);
  const params = new BehaviorSubject(convertToParamMap(tab ? { tab } : {}));
  TestBed.configureTestingModule({
    imports: [GrupoDetalle],
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: TeamsApi, useValue: stub },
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
});
