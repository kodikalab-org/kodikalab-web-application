import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AgentChatStore, MAX_SAVED_CHATS } from './agent-chat-store';
import { API_URL } from './api';
import { Session } from './session';

describe('Assistant chat history in the browser', () => {
  let store: AgentChatStore;
  let session: Session;
  let http: HttpTestingController;
  let url: string;

  const signIn = (email: string) => {
    session.account.set({ token: 't', email, role: 'COACH', expiresAt: Date.now() + 60_000 });
    TestBed.tick();
  };

  function boot() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    session = TestBed.inject(Session);
    session.logout();
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
    store = TestBed.inject(AgentChatStore);
  }

  const exchange = (question: string, extra: Record<string, unknown> = {}) => {
    store.send(question);
    http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c-1', agent: 'general', message: 'Respuesta', ...extra });
  };

  beforeEach(() => {
    localStorage.clear();
    boot();
    signIn('ana@kodikalab.test');
  });
  afterEach(() => {
    http.verify();
    session.logout();
    localStorage.clear();
  });

  it('has no history until a conversation gets its first answer', () => {
    expect(store.history()).toEqual([]);
    store.send('Hola');
    expect(store.history()).toEqual([]);
    http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c-1', agent: 'general', message: 'Hola' });
    expect(store.history().map((chat) => chat.title)).toEqual(['Hola']);
  });

  it('keeps the chats after a reload and shortens long titles', () => {
    exchange('x'.repeat(200));
    boot();
    signIn('ana@kodikalab.test');
    expect(store.messages()).toEqual([]);
    expect(store.history()).toHaveLength(1);
    expect(store.history()[0].title.length).toBeLessThanOrEqual(60);
    store.openChat(store.history()[0].id);
    expect(store.messages().map((message) => message.author)).toEqual(['user', 'agent']);
  });

  it('starts a new chat without losing the previous one, and reopens it with its conversation id', () => {
    exchange('Primera');
    store.newChat();
    exchange('Segunda');
    expect(store.history().map((chat) => chat.title)).toEqual(['Segunda', 'Primera']);
    store.openChat(store.history()[1].id);
    expect(store.messages()[0].text).toBe('Primera');
    store.send('Sigo');
    const request = http.expectOne(`${url}/agent/chat`);
    expect(request.request.body.conversationId).toBe('c-1');
    request.flush({ conversationId: 'c-1', agent: 'general', message: 'Ok' });
    expect(store.history()).toHaveLength(2);
  });

  it('gives new messages ids above every saved one', () => {
    exchange('Primera');
    boot();
    signIn('ana@kodikalab.test');
    exchange('Otra');
    const ids = store.history().flatMap((chat) => chat.messages.map((message) => message.id));
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
  });

  it('never saves a navigation, so reopening a chat cannot move the user', () => {
    exchange('Llévame a grupos', { navigation: { destination: 'GROUPS', label: 'Grupos' } });
    const saved = Object.values(localStorage).join('');
    expect(saved).not.toContain('"navigation"');
  });

  it('never shows one account the chats of another', () => {
    exchange('Secreto de Ana');
    signIn('luis@kodikalab.test');
    expect(store.history()).toEqual([]);
    expect(store.messages()).toEqual([]);
    signIn('ana@kodikalab.test');
    expect(store.history()).toHaveLength(1);
  });

  it('deletes one chat or all of them, clearing the screen when the open one goes', () => {
    exchange('Primera');
    store.newChat();
    exchange('Segunda');
    store.removeChat(store.history()[0].id);
    expect(store.messages()).toEqual([]);
    expect(store.history().map((chat) => chat.title)).toEqual(['Primera']);
    store.clearHistory();
    expect(store.history()).toEqual([]);
    expect(Object.values(localStorage).join('')).not.toContain('Primera');
  });

  it('keeps only the most recent chats', () => {
    for (let index = 0; index <= MAX_SAVED_CHATS; index++) {
      store.newChat();
      exchange(`Chat ${index}`);
    }
    expect(store.history()).toHaveLength(MAX_SAVED_CHATS);
    expect(store.history().at(-1)!.title).toBe('Chat 1');
  });

  it('ignores a damaged or unavailable storage', () => {
    localStorage.setItem('kodikalab.agent-chats.ana@kodikalab.test', '{not json');
    boot();
    signIn('ana@kodikalab.test');
    expect(store.history()).toEqual([]);
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    exchange('Sigue funcionando');
    expect(store.messages()).toHaveLength(2);
    write.mockRestore();
  });
});
