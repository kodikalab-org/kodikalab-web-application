import { HttpErrorResponse } from '@angular/common/http';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { TeamApi, TopicReport } from '../../../core/team-api';
import { GrupoProgreso } from './grupo-progreso';

const INVALID = 'No se pudo generar un reporte de temas válido';
const conflict = (errors: Record<string, string>) =>
  new HttpErrorResponse({ status: 409, error: { message: INVALID, errors } });

async function open(topics: () => Observable<unknown>) {
  TestBed.configureTestingModule({
    imports: [GrupoProgreso],
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: TeamApi, useValue: { topics } }],
  });
  const fixture = TestBed.createComponent(GrupoProgreso);
  fixture.componentRef.setInput('grupoId', 7);
  fixture.componentRef.setInput('coach', true);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, text: () => root.textContent!.replace(/\s+/g, ' ') };
}

const retry = (root: HTMLElement) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent?.includes('Reintentar'));

describe('Progreso del grupo (coach)', () => {
  for (const [field, backend, missing] of [
    ['members', 'No hay integrantes activos para analizar el rendimiento', 'integrantes activos en el grupo'],
    ['assignments', 'No hay problemas asignados en competencias FINALIZADA', 'un concurso finalizado con problemas asignados'],
    [
      'resolutions',
      'No hay resoluciones definitivas de integrantes activos en competencias FINALIZADA; resoluciones pendientes: 0',
      'envíos con veredicto de integrantes activos en concursos finalizados',
    ],
  ]) {
    it(`explica los datos que faltan cuando no hay ${field}, sin mostrar un error`, async () => {
      const { root, text } = await open(() => throwError(() => conflict({ [field]: backend })));
      expect(text()).toContain('Todavía no hay datos para medir el rendimiento');
      expect(text()).toContain(`Falta ahora: ${missing}`);
      expect(text()).not.toContain(INVALID);
      expect(root.querySelector('[role="alert"]')).toBeNull();
    });
  }

  it('mantiene el error con reintento cuando los datos están inconsistentes', async () => {
    const { root, text } = await open(() => throwError(() => conflict({ topics: 'Falta la clasificación por tema de los problemas: [3]' })));
    expect(root.querySelector('[role="alert"]')?.textContent).toContain(INVALID);
    expect(retry(root)).toBeDefined();
    expect(text()).not.toContain('Todavía no hay datos');
  });

  it('mantiene el error con reintento cuando el servidor falla y se recupera al reintentar', async () => {
    let calls = 0;
    const report: TopicReport = {
      teamId: 7, metric: '', comparisonCriterion: '', comparisonExplanation: '', activeMembers: 2, pendingResolutions: 0,
      topics: [{ topicId: 1, topicName: 'Grafos', assignedProblems: 2, solvedProblems: 1, unsolvedProblems: 1, solvingMembers: 1, pendingResolutions: 0, coveragePercentage: 50, lowestCoverage: true }],
    };
    const { fixture, root, text } = await open(() =>
      ++calls === 1 ? throwError(() => new HttpErrorResponse({ status: 503 })) : of(report),
    );
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    retry(root)!.click();
    fixture.detectChanges();
    expect(text()).toContain('Grafos');
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });
});
