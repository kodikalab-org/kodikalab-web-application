import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AgentChat } from './agent-chat';
import { AgentChatStore } from '../../core/agent-chat-store';
import { API_URL } from '../../core/api';
import { Session } from '../../core/session';

describe('US-15 team search in the existing assistant', () => {
  let http: HttpTestingController;
  let store: AgentChatStore;
  let url: string;
  const conversationId = '6d778b44-a0fc-4eb8-bcd1-b6f13f743217';
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const session = TestBed.inject(Session);
    session.logout();
    session.account.set({ token: 'test', email: 'practitioner@kodikalab.test', role: 'PRACTICANTE', expiresAt: Date.now() + 60000 });
    TestBed.tick();
    store = TestBed.inject(AgentChatStore);
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
  });
  afterEach(() => { http.verify(); TestBed.inject(Session).logout(); localStorage.clear(); });
  const reply = (message: string, teams?: unknown[]) => http.expectOne(`${url}/agent/chat`).flush({ conversationId, agent: 'teams', message, ...(teams ? { teams } : {}) });

  it('explains that only group-search criteria have temporary memory', async () => {
    const fixture = TestBed.createComponent(AgentChat); await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('15 minutos');
    expect(fixture.nativeElement.textContent).toContain('Para otros temas');
  });

  it('preserves backend ordering and displays every partial-match difference', async () => {
    const fixture = TestBed.createComponent(AgentChat);
    await fixture.whenStable();
    store.send('Busco grupo martes Div3');
    reply('Opciones reales', [
      { groupId: 9, name: 'Exacto', expectedLevel: 'Div3', sessionSchedule: 'martes', differences: [] },
      { groupId: 2, name: 'Alternativa', expectedLevel: 'Div2', sessionSchedule: 'jueves', differences: ['Nivel distinto', 'Horario no verificable'] },
    ]);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect([...root.querySelectorAll('[data-team-id]')].map(card => card.getAttribute('data-team-id'))).toEqual(['9', '2']);
    expect(root.textContent).toContain('Nivel distinto');
    expect(root.textContent).toContain('Horario no verificable');
  });

  it('continues an incomplete search using the same conversation without sending a user id', async () => {
    const fixture = TestBed.createComponent(AgentChat); await fixture.whenStable();
    store.send('Busco un grupo'); reply('Indica disponibilidad y nivel'); await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-team-id]')).toBeNull();
    store.send('martes, cualquier nivel');
    const request = http.expectOne(`${url}/agent/chat`);
    expect(request.request.body).toEqual({ message: 'martes, cualquier nivel', conversationId });
    request.flush({ conversationId, agent: 'teams', message: 'Listo', teams: [] });
  });

  it('starts a fresh conversation when the user chooses a new chat', () => {
    store.send('Busco un grupo'); reply('Indica disponibilidad y nivel');
    store.newChat(); store.send('Nueva búsqueda, cualquier horario, Div3');
    const request = http.expectOne(`${url}/agent/chat`);
    expect(request.request.body.conversationId).toBeUndefined();
    request.flush({ conversationId: 'new', agent: 'teams', message: 'Listo', teams: [] });
  });

  it('shows no eligible groups without inventing cards', async () => {
    const fixture = TestBed.createComponent(AgentChat); await fixture.whenStable();
    store.send('Busco un grupo martes Div3'); reply('No hay grupos elegibles', []); await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('No hay grupos elegibles para esta búsqueda');
    expect(fixture.nativeElement.querySelector('[data-team-id]')).toBeNull();
  });

  it('escapes group data instead of interpreting it as HTML', async () => {
    const fixture = TestBed.createComponent(AgentChat); await fixture.whenStable();
    store.send('Busco un grupo'); reply('Opciones', [{ groupId: 1, name: '<script>bad()</script>', expectedLevel: null, sessionSchedule: null, differences: ['<img src=x onerror=bad()>'] }]);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[data-team-id] script, [data-team-id] img')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('<script>bad()</script>');
  });

  it('shows provider errors, releases loading and allows retrying the search', () => {
    store.send('Busco un grupo'); expect(store.sending()).toBe(true);
    http.expectOne(`${url}/agent/chat`).flush({ message: 'El asistente no está disponible' }, { status: 503, statusText: 'Unavailable' });
    expect(store.sending()).toBe(false); expect(store.error()).toContain('El asistente no está disponible');
    expect(store.retryFailed()).toBe(true); reply('Indica disponibilidad y nivel');
  });
});
