import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { ResultsLive } from './results-live';

describe('Official results wording', () => {
  it('writes a single solved problem in singular', () => {
    const params = convertToParamMap({ teamId: '1' });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: params }, queryParamMap: of(params) } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ResultsLive);
    fixture.detectChanges();
    http
      .expectOne((r) => r.url.endsWith('/competitions') && r.params.get('teamId') === '1')
      .flush({ teamId: 1, total: 0, items: [] });
    http
      .expectOne((r) => r.url.endsWith('/competitions/teams/1/official-results'))
      .flush([{ id: 1, competitionId: 1, teamId: 1, eventName: 'Final', competitionEndsAt: '2026-10-31T18:00:00Z', finalPosition: 1, solvedProblems: 1, status: 'CONFIRMADO', registeredAt: '', confirmedAt: null }]);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('1 problema resuelto');
    expect(text).not.toContain('1 problemas');
  });
});

describe('Official results and the scoreboard', () => {
  function open() {
    const params = convertToParamMap({ teamId: '1' });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: params }, queryParamMap: of(params) } },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ResultsLive);
    fixture.detectChanges();
    http
      .expectOne((r) => r.url.endsWith('/competitions') && r.params.get('teamId') === '1')
      .flush({ teamId: 1, total: 1, items: [{ id: 30, eventName: 'Final', status: 'EN_CURSO', startsAt: null, endsAt: null, problemsCount: 1 }] });
    http.expectOne((r) => r.url.endsWith('/competitions/teams/1/official-results')).flush([]);
    fixture.detectChanges();
    return { http, fixture, root: fixture.nativeElement as HTMLElement };
  }
  const link = (root: HTMLElement, label: string) =>
    Array.from(root.querySelectorAll('a')).find((a) => a.textContent?.includes(label))?.getAttribute('href');

  it('explains when the official result is registered and links to the contests of the group', () => {
    const { root } = open();
    expect(root.textContent!.replace(/\s+/g, ' ')).toContain('El resultado oficial se registra cuando el concurso está finalizado');
    expect(link(root, 'Ver concursos del grupo')).toBe('/coach/concursos?teamId=1');
    expect(link(root, 'Ver marcador')).toBeUndefined();
  });

  it('links to the scoreboard of the selected competition', () => {
    const { http, fixture, root } = open();
    const select = root.querySelector<HTMLSelectElement>('select[formControlName="competitionId"]')!;
    select.value = '30';
    select.dispatchEvent(new Event('change'));
    http.expectOne((r) => r.url.endsWith('/competitions/30/official-result')).flush({}, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(link(root, 'Ver marcador')).toBe('/coach/concursos/30/marcador');
  });
});
