import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { ProblemasAsignadosCoach } from './coach/asignar-problema/components/problemas-asignados-coach/problemas-asignados-coach';
import { ConcursosLista } from './concursos/concursos-lista/concursos-lista';
import { configure, team, teamRequest } from './concursos/concursos-test-data';
import { CrearGrupo } from './grupos/crear-grupo/crear-grupo';
import { ProblemasAsignados } from './practicante/problemas-asignados/problemas-asignados';
import { ProgresoTema } from './progreso-tema/progreso-tema';

@Component({ template: '' })
class Blank {}

const mine = [team(1, 'Alfa', 'ACTIVO'), team(2, 'Beta', 'ACTIVO')];
const owned = mine.map((group) => ({ ...group, membership: undefined, activeMembers: 3, status: 'ACTIVO' }));

describe('Choices survive reloading the page', () => {
  let http: HttpTestingController;
  const setup = () => (http = configure([provideRouter([{ path: '**', component: Blank }])]));

  beforeEach(() => {
    sessionStorage.clear();
    setup();
  });
  afterEach(() => sessionStorage.clear());

  async function create<T>(component: Type<T>, address = '/pagina') {
    const router = TestBed.inject(Router);
    await router.navigateByUrl(address);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    return { fixture, page: fixture.componentInstance as any, navigate };
  }
  /** What reloading does: a new application over the same tab storage. */
  const reload = () => {
    TestBed.resetTestingModule();
    setup();
  };
  const wrote = (params: object) => [[], expect.objectContaining({ queryParams: params, replaceUrl: true })];

  it('keeps the group chosen in the contest list in the address', async () => {
    const { page, navigate } = await create(ConcursosLista, '/concursos?teamId=2');
    expect(page.filter()).toBe(2);
    page.selectTeam('1');
    expect(navigate).toHaveBeenLastCalledWith(...wrote({ teamId: 1 }));
    page.selectTeam('');
    expect(navigate).toHaveBeenLastCalledWith(...wrote({ teamId: null }));
  });

  for (const [name, component, groups] of [
    ['practitioner', ProblemasAsignados, mine], ['coach', ProblemasAsignadosCoach, owned],
  ] as const) {
    it(`keeps the group of the ${name} assigned problems in the address`, async () => {
      const { page, navigate } = await create(component as Type<unknown>);
      teamRequest(http).flush(groups);
      page.form.controls.equipo.setValue('2');
      expect(navigate).toHaveBeenLastCalledWith(...wrote({ teamId: 2 }));
    });
  }

  it('keeps the group of the progress by topic in the address', async () => {
    const { page, navigate } = await create(ProgresoTema);
    teamRequest(http).flush(mine);
    page.teamControl.setValue(2);
    expect(navigate).toHaveBeenLastCalledWith(...wrote({ equipo: 2 }));
  });

  it('brings back what was typed when a later step of the group wizard is reloaded', async () => {
    (await create(CrearGrupo)).page.general.patchValue({ nombre: 'Grafos', nivel: 'Intermedio', cupo: 12 });
    reload();
    expect((await create(CrearGrupo, '/coach/grupos/crear?paso=3')).page.general.getRawValue()).toEqual(
      expect.objectContaining({ nombre: 'Grafos', cupo: 12 }));
  });

  it('starts the group wizard empty from its first step', async () => {
    (await create(CrearGrupo)).page.general.patchValue({ nombre: 'Grafos' });
    reload();
    expect((await create(CrearGrupo)).page.general.controls.nombre.value).toBe('');
  });
});
