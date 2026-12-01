import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_URL } from '../../core/api';
import { Session } from '../../core/session';
import { RankingLive } from './ranking-live';
import { criterionText } from './ranking-criteria';

const GROUPS = [
  {
    groupId: 5, name: 'Grupo Alfa', status: 'ACTIVO',
    membership: { membershipId: 50, status: 'ACTIVO', teamRole: 'MIEMBRO' },
  },
];

const RANKING = {
  teamId: 5,
  status: 'CALCULATED',
  orderingCriterion: 'DISTINCT_ACCEPTED_PROBLEMS_DESC',
  tieCriterion: 'SHARED_POSITION_1_1_3',
  members: [
    { membershipId: 1, userId: 11, fullName: 'Usuario A', position: 1, acceptedProblems: 4 },
    { membershipId: 2, userId: 12, fullName: 'Usuario B', position: 1, acceptedProblems: 4 },
    { membershipId: 3, userId: 13, fullName: 'Usuario C', position: 3, acceptedProblems: 2 },
    { membershipId: 4, userId: 14, fullName: 'Usuario D', position: 4, acceptedProblems: 1 },
  ],
};

describe('RankingLive page', () => {
  async function open(role: 'PRACTICANTE' | 'COACH' = 'PRACTICANTE') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'ranking', component: RankingLive }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: '/api' },
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(Session).logout();
    TestBed.inject(Session).account.set({
      token: 't', email: 'a@b.c', role, expiresAt: Date.now() + 3_600_000,
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/ranking?teamId=5', RankingLive);
    http.expectOne('/api/teams/me').flush(GROUPS);
    if (role === 'PRACTICANTE') http.expectOne('/api/analytics/teams/5/progress/me').flush({ userId: 12 });
    http.expectOne('/api/analytics/teams/5/standings').flush(RANKING);
    harness.detectChanges();
    await harness.fixture.whenStable();
    harness.detectChanges();
    return { http, root: harness.routeNativeElement as HTMLElement };
  }

  it('translates the criteria codes to Spanish sentences instead of printing them', async () => {
    const { root } = await open();
    const text = root.textContent!;
    expect(text).toContain('Ordenado por problemas aceptados distintos');
    expect(text).toContain('Empates comparten posición (1, 1, 3)');
    expect(text).not.toContain('DISTINCT_ACCEPTED_PROBLEMS_DESC');
    expect(text).not.toContain('SHARED_POSITION_1_1_3');
  });

  it('shows the group name instead of its id', async () => {
    const { root } = await open();
    expect(root.querySelector('caption')!.textContent).toContain('Ranking de Grupo Alfa');
    expect(root.querySelector('caption')!.textContent).not.toContain('5');
  });

  it('uses the shared table, emphasizes the top three and highlights my row', async () => {
    const { root } = await open();
    expect(root.querySelector('table.kl-table')).not.toBeNull();
    const rows = Array.from(root.querySelectorAll('tbody tr'));
    expect(rows.map((r) => r.querySelector('td')!.textContent!.trim())).toEqual(['1', '1', '3', '4']);
    expect(rows[0].querySelector('.rk-gold')).not.toBeNull();
    expect(rows[2].querySelector('.rk-bronze')).not.toBeNull();
    expect(rows[3].querySelector('.rk-medal')).toBeNull();
    expect(rows.map((r) => r.getAttribute('aria-current'))).toEqual([null, 'true', null, null]);
    expect(rows[1].textContent).toContain('(tú)');
  });

  it('does not ask for my progress when the viewer is the coach', async () => {
    const { http, root } = await open('COACH');
    http.expectNone('/api/analytics/teams/5/progress/me');
    expect(root.querySelector('tr[aria-current="true"]')).toBeNull();
  });
});

describe('criterionText', () => {
  it('maps known codes, humanizes unknown codes and keeps sentences', () => {
    expect(criterionText('SHARED_POSITION_1_1_3')).toBe('Empates comparten posición (1, 1, 3)');
    expect(criterionText('SOME_NEW_RULE')).toBe('Some new rule');
    expect(criterionText('Ya es una frase')).toBe('Ya es una frase');
    expect(criterionText(undefined)).toBe('');
  });
});
