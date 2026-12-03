import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AgentResponse } from '../../core/agent-api';
import { AgentChatStore } from '../../core/agent-chat-store';
import { API_URL } from '../../core/api';
import { Session } from '../../core/session';
import { AgentChat } from './agent-chat';

describe('Assistant choices', () => {
  let http: HttpTestingController;
  let url: string;
  const response: AgentResponse = {
    conversationId: 'c', agent: 'actions', message: 'Hay varios grupos.',
    choices: { prompt: 'Elige un grupo', options: [
      { label: 'GPC UPC Senior', detail: 'Ingreso directo', message: 'Quiero unirme a GPC UPC Senior (#9)' },
      { label: 'Grupo Beta', detail: null, message: 'Quiero unirme a Grupo Beta (#3)' },
    ] },
  };
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Session).account.set({ token: 't', email: 'p@kodikalab.test', role: 'PRACTICANTE', expiresAt: Date.now() + 60_000 });
    TestBed.tick();
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
  });
  afterEach(() => { TestBed.inject(Session).logout(); localStorage.clear(); });

  async function render() {
    const fixture = TestBed.createComponent(AgentChat);
    await fixture.whenStable();
    return { fixture, store: TestBed.inject(AgentChatStore), root: fixture.nativeElement as HTMLElement };
  }
  const options = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('[data-choice]')];
  const stored = (extra: { role: 'USER' | 'ASSISTANT'; content: string; response?: AgentResponse }[]) => ({
    id: 'c', title: 't', createdAt: '', updatedAt: '',
    messages: extra.map((item, index) => ({ id: index + 1, createdAt: '', ...item })),
  });

  it('offers each option as a button and sends its message in the same conversation', async () => {
    const { fixture, store, root } = await render();
    store.send('Quiero unirme');
    http.expectOne(`${url}/agent/chat`).flush(response);
    await fixture.whenStable();
    const group = root.querySelector('[role="group"][aria-label="Elige un grupo"]')!;
    expect(group.textContent).toContain('Ingreso directo');
    expect(options(root).length).toBe(2);

    options(root)[0].click();
    await fixture.whenStable();
    expect(options(root).every((button) => button.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(options(root)[0].getAttribute('aria-pressed')).toBe('true');
    options(root)[1].click();
    const request = http.expectOne(`${url}/agent/chat`);
    expect(request.request.body).toEqual({ message: 'Quiero unirme a GPC UPC Senior (#9)', conversationId: 'c' });
  });

  it('keeps only the choices of the last assistant message active after reopening a chat', async () => {
    const { fixture, store, root } = await render();
    store.openDetail(stored([
      { role: 'ASSISTANT', content: 'Hay varios grupos.', response },
      { role: 'USER', content: 'Quiero unirme a Grupo Beta (#3)' },
      { role: 'ASSISTANT', content: 'Hay varios grupos.', response },
    ]));
    await fixture.whenStable();
    const [first, second, third, fourth] = options(root);
    expect([first.disabled, second.disabled, third.disabled, fourth.disabled]).toEqual([true, true, false, false]);
    expect(second.getAttribute('aria-pressed')).toBe('true');
    expect(first.getAttribute('aria-pressed')).toBe('false');
    first.click();
    http.expectNone(`${url}/agent/chat`);
  });

  it('deactivates the choices once a later assistant message arrives', async () => {
    const { fixture, store, root } = await render();
    store.openDetail(stored([
      { role: 'ASSISTANT', content: 'Hay varios grupos.', response },
      { role: 'USER', content: 'otra cosa' },
      { role: 'ASSISTANT', content: 'Claro' },
    ]));
    await fixture.whenStable();
    expect(options(root).every((button) => button.disabled)).toBe(true);
  });

  it('names the new chat button of the compact view', async () => {
    const { fixture, store, root } = await render();
    store.send('hola');
    await fixture.whenStable();
    expect(root.querySelector('button[aria-label="Nuevo chat"]')).not.toBeNull();
    expect(root.textContent).not.toContain('Nueva conversación');
  });
});
