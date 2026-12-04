import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { TeamApi } from '../../../core/team-api';
import { GrupoConcursos } from './grupo-concursos';

const CONTEST = {
  competitionId: 30, teamId: 7, eventName: 'Maratón', status: 'EN_CURSO',
  startsAt: '2026-12-01T10:00:00Z', endsAt: '2026-12-01T12:00:00Z', problemsCount: 2,
};

async function open(coach: boolean) {
  TestBed.configureTestingModule({
    imports: [GrupoConcursos],
    providers: [provideRouter([]), { provide: TeamApi, useValue: { competitions: () => of([CONTEST]) } }],
  });
  const fixture = TestBed.createComponent(GrupoConcursos);
  fixture.componentRef.setInput('grupoId', 7);
  fixture.componentRef.setInput('coach', coach);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return [...(fixture.nativeElement as HTMLElement).querySelectorAll('li a')].map((a) => [
    a.textContent!.trim(), a.getAttribute('href'),
  ]);
}

describe('Concursos del grupo', () => {
  it('lleva al coach al marcador de cada concurso', async () => {
    expect(await open(true)).toEqual([['Ver marcador', '/coach/concursos/30/marcador']]);
  });

  it('mantiene para el practicante solo el enlace al detalle del concurso', async () => {
    expect(await open(false)).toEqual([['Maratón', '/concursos/7/30']]);
  });
});
