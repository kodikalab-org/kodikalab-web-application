import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { API_URL } from '../core/api';
import { Session } from '../core/session';
import { ProgressLive } from '../pages/progreso-equipos/progress-live';

describe('TeamFrame group preselection', () => {
  let http: HttpTestingController;

  const groups = [
    { groupId: 4, name: 'Grupo Alfa', membership: { status: 'ACTIVO' } },
    { groupId: 5, name: 'Grupo Beta', membership: { status: 'ACTIVO' } },
  ];

  async function setup(initial: Record<string, string>) {
    const params = new BehaviorSubject(convertToParamMap(initial));
    await TestBed.configureTestingModule({
      imports: [ProgressLive],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: '/api' },
        {
          provide: ActivatedRoute,
          deps: [Router],
          useFactory: (router: Router) => ({
            queryParamMap: params,
            snapshot: router.routerState.snapshot.root,
          }),
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    TestBed.inject(Session).logout();
    TestBed.inject(Session).account.set({
      token: 'test-token',
      email: 'test@example.com',
      role: 'PRACTICANTE',
      expiresAt: Date.now() + 3600_000,
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ProgressLive);
    fixture.detectChanges();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  const select = (root: HTMLElement) => root.querySelector<HTMLSelectElement>('select')!;

  afterEach(() => http?.verify());

  it('preselects the group named by ?teamId when several groups are available', async () => {
    const { fixture, root } = await setup({ teamId: '5' });
    http.expectOne((r) => r.url === "/api/problems/assigned").flush({ teamId: 5, total: 0, items: [] });
    http.expectOne("/api/analytics/teams/5/progress/me").flush({ teamId: 5, acceptedProblems: 0 });
    http.expectOne('/api/teams/me').flush(groups);
    fixture.detectChanges();

    expect(select(root).value).toBe('5');
  });

  it('keeps nothing selected when ?teamId does not match any available group', async () => {
    const { fixture, root } = await setup({ teamId: '99' });
    http.expectOne((r) => r.url === "/api/problems/assigned").flush({ teamId: 99, total: 0, items: [] });
    http.expectOne("/api/analytics/teams/99/progress/me").flush({ teamId: 99, acceptedProblems: 0 });
    http.expectOne('/api/teams/me').flush(groups);
    fixture.detectChanges();

    expect(select(root).selectedIndex).toBe(-1);
  });

  it('still auto-selects the only available group when no ?teamId is given', async () => {
    const { fixture, root } = await setup({});
    http.expectOne('/api/teams/me').flush([groups[0]]);
    fixture.detectChanges();

    expect(select(root).value).toBe('4');
  });
});
