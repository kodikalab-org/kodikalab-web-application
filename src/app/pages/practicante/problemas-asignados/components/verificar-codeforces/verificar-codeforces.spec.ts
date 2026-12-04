import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { API_URL } from '../../../../../core/api';
import { POLL_ATTEMPTS, POLL_DELAY_MS, VerificarCodeforces } from './verificar-codeforces';

const URL = '/api/competitions/teams/12/problems/51/resolutions/codeforces';
const answer = (found: number, pending = false) => ({
  handle: 'tester', found, imported: found, updated: 0, pending,
  progress: { teamId: 12, membershipId: 1, userId: 1, acceptedProblems: 0 },
});

describe('VerificarCodeforces', () => {
  let http: HttpTestingController;

  async function setup(blocked: string | null = null) {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: API_URL, useValue: '/api' }],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(VerificarCodeforces);
    fixture.componentRef.setInput('teamId', 12);
    fixture.componentRef.setInput('competitionProblemId', 51);
    fixture.componentRef.setInput('blocked', blocked);
    let verified = 0;
    fixture.componentInstance.verified.subscribe(() => verified++);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const button = () => root.querySelector('button')!;
    const text = () => root.textContent!.replace(/\s+/g, ' ');
    const click = () => {
      button().click();
      fixture.detectChanges();
    };
    return { fixture, button, text, click, verified: () => verified };
  }

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
  });

  it('asks the server to verify and says how many submissions it found', async () => {
    const { click, fixture, text, verified, button } = await setup();
    click();
    expect(button().disabled).toBe(true);
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('POST');
    request.flush(answer(2));
    fixture.detectChanges();
    expect(text()).toContain('Encontramos 2 envíos de tester');
    expect(verified()).toBe(1);
    expect(button().disabled).toBe(false);
  });

  it('explains that there are no submissions between the start and the end of the competition', async () => {
    const { click, fixture, text } = await setup();
    click();
    http.expectOne(URL).flush(answer(0));
    fixture.detectChanges();
    expect(text()).toContain('No encontramos envíos de tester para este problema entre el inicio y el fin de la competencia.');
  });

  it('asks again while Codeforces is still judging', async () => {
    vi.useFakeTimers();
    const { click, fixture, text, verified } = await setup();
    click();
    http.expectOne(URL).flush(answer(1, true));
    fixture.detectChanges();
    expect(text()).toContain('todavía está evaluando');
    vi.advanceTimersByTime(POLL_DELAY_MS);
    http.expectOne(URL).flush(answer(1));
    fixture.detectChanges();
    expect(text()).toContain('Encontramos 1 envío de tester');
    expect(verified()).toBe(2);
  });

  it('stops asking after a limit and suggests trying later', async () => {
    vi.useFakeTimers();
    const { click, fixture, text, button } = await setup();
    click();
    for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt++) {
      http.expectOne(URL).flush(answer(1, true));
      vi.advanceTimersByTime(POLL_DELAY_MS);
    }
    fixture.detectChanges();
    http.expectNone(URL);
    expect(text()).toContain('Sigue en evaluación');
    expect(button().disabled).toBe(false);
  });

  it('shows the reason sent by the server, such as a missing handle', async () => {
    const { click, fixture, text } = await setup();
    click();
    http.expectOne(URL).flush(
      { message: 'Agrega tu usuario de Codeforces en tu perfil para verificar tus envíos' },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();
    expect(text()).toContain('Agrega tu usuario de Codeforces');
  });

  it('cannot verify while the problem is blocked', async () => {
    const { button, text } = await setup('La competencia aún no ha comenzado.');
    expect(button().disabled).toBe(true);
    expect(text()).toContain('La competencia aún no ha comenzado.');
  });
});
