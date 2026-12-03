import { Component } from '@angular/core';
import { ComponentFixture, DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AgentChatStore } from '../../core/agent-chat-store';
import { AgentNavigator } from '../../core/agent-navigation';
import { API_URL } from '../../core/api';
import { Session } from '../../core/session';
import { AgentPanel } from './agent-panel';

@Component({ template: '' })
class Blank {}

const emptyPage = { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 };

describe('Floating agent panel', () => {
  let fixture: ComponentFixture<AgentPanel>;
  let session: Session;
  let http: HttpTestingController;
  let url: string;
  const root = () => fixture.nativeElement as HTMLElement;
  const toggle = () => root().querySelector<HTMLButtonElement>('[data-testid="agent-toggle"]');
  const dialog = () => root().querySelector('[role="dialog"]');

  const notice = () => root().querySelector<HTMLElement>('[role="status"][data-testid="agent-trip"]');

  async function open(path: string, signedIn = true) {
    if (signedIn) {
      session.account.set({ token: 't', email: 'c@kodikalab.test', role: 'COACH', expiresAt: Date.now() + 60_000 });
    }
    await TestBed.inject(Router).navigateByUrl(path);
    fixture = TestBed.createComponent(AgentPanel);
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(),
      provideRouter(['', 'login', 'grupos', 'concursos', 'coach/concursos', 'coach/asistente', 'onboarding/coach/experiencia']
        .map((path) => ({ path, component: Blank }))),
    ] });
    session = TestBed.inject(Session);
    session.logout();
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
  });
  afterEach(() => { http.verify(); session.logout(); localStorage.clear(); });

  for (const path of ['/', '/login', '/coach/asistente', '/onboarding/coach/experiencia']) {
    it(`stays hidden on ${path}`, async () => {
      await open(path);
      expect(toggle()).toBeNull();
    });
  }

  it('stays hidden without a session', async () => {
    await open('/grupos', false);
    expect(toggle()).toBeNull();
  });

  it('stays open with its conversation while the user changes page', async () => {
    await open('/grupos');
    toggle()!.click();
    await fixture.whenStable();
    http.expectOne(`${url}/teams/me`).flush([]);
    http.expectOne(`${url}/agent/conversations?page=0&size=20`).flush(emptyPage);
    TestBed.inject(AgentChatStore).send('hola');
    http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'none', message: 'No puedo ayudarte' });

    await TestBed.inject(Router).navigateByUrl('/concursos');
    await fixture.whenStable();

    expect(dialog()?.textContent).toContain('No puedo ayudarte');
  });

  it('closes with Escape', async () => {
    await open('/grupos');
    toggle()!.click();
    await fixture.whenStable();
    http.expectOne(`${url}/teams/me`).flush([]);
    http.expectOne(`${url}/agent/conversations?page=0&size=20`).flush(emptyPage);

    dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(dialog()).toBeNull();
    expect(toggle()).not.toBeNull();
  });

  it('announces where the assistant moved, even with the panel closed, and goes back', async () => {
    await open('/grupos');
    const router = TestBed.inject(Router);

    TestBed.inject(AgentNavigator).go('CONTESTS');
    await vi.waitFor(() => expect(notice()?.textContent).toContain('Te llevé a Concursos'));

    expect(dialog()).toBeNull();
    notice()!.querySelector<HTMLButtonElement>('[data-testid="agent-trip-back"]')!.click();
    await vi.waitFor(() => expect(router.url).toBe('/grupos'));
    await fixture.whenStable();
    expect(notice()?.textContent?.trim()).toBe('');
  });

  it('lets the user dismiss the notice', async () => {
    await open('/grupos');
    TestBed.inject(AgentNavigator).go('CONTESTS');
    await vi.waitFor(() => expect(notice()?.textContent).toContain('Volver'));

    notice()!.querySelector<HTMLButtonElement>('[aria-label="Descartar aviso"]')!.click();
    await fixture.whenStable();

    expect(notice()?.textContent?.trim()).toBe('');
    expect(TestBed.inject(Router).url).toBe('/coach/concursos');
  });

  it('explains how to recover when the assistant chunk fails to load', async () => {
    // Rebuild the module: the manual defer behavior cannot be set once the outer setup has injected.
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual, providers: [
      provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: 'grupos', component: Blank }]),
    ] });
    session = TestBed.inject(Session);
    http = TestBed.inject(HttpTestingController);
    await open('/grupos');
    toggle()!.click();
    await fixture.whenStable();
    const [block] = await fixture.getDeferBlocks();

    await block.render(DeferBlockState.Error);

    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain('No se pudo cargar el asistente');
  });
});
