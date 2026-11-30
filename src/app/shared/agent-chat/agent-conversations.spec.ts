import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AgentChatStore, TIMEOUT_MESSAGE } from '../../core/agent-chat-store';
import { AgentConversations, HISTORY_PAGE_SIZE } from './agent-conversations';
import { AgentDoneMarks } from './agent-done';
import { ConversationSummary } from '../../core/agent-api';
import { API_URL } from '../../core/api';
import { Session } from '../../core/session';

const summary = (id: string, title = `Chat ${id}`): ConversationSummary =>
  ({ id, title, createdAt: '2026-11-29T19:00:00-05:00', updatedAt: '2026-11-29T19:05:00-05:00' });

const page = (ids: string[], number: number, totalPages: number) =>
  ({ content: ids.map((id) => summary(id)), page: number, size: HISTORY_PAGE_SIZE, totalElements: 99, totalPages });

const NO_CONTENT = { status: 204, statusText: 'No Content' };

describe('Assistant conversations kept by the server', () => {
  let store: AgentChatStore;
  let conv: AgentConversations;
  let marks: AgentDoneMarks;
  let session: Session;
  let http: HttpTestingController;
  let url: string;

  const signIn = (email: string, role: 'COACH' | 'PRACTICANTE' = 'COACH') => {
    session.account.set({ token: 't', email, role, expiresAt: Date.now() + 60_000 });
    TestBed.tick();
  };

  function boot() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([{ path: '**', children: [] }])] });
    session = TestBed.inject(Session);
    session.logout();
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
    store = TestBed.inject(AgentChatStore);
    conv = TestBed.inject(AgentConversations);
    marks = TestBed.inject(AgentDoneMarks);
  }

  const list = (query = 'page=0&size=20') =>
    http.expectOne((request) => request.url === `${url}/agent/conversations` && request.params.toString() === query);
  const chat = () => http.expectOne(`${url}/agent/chat`);
  const detail = (id: string, extra: Record<string, unknown> = {}) => ({
    ...summary(id),
    messages: [
      { id: 1, role: 'USER', content: 'Hola', createdAt: '2026-11-29T19:00:00-05:00' },
      {
        id: 2, role: 'ASSISTANT', content: 'Respuesta', createdAt: '2026-11-29T19:00:05-05:00',
        response: { conversationId: id, agent: 'general', message: 'Respuesta', ...extra },
      },
    ],
  });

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

  it('loads the first page once and appends the next one on demand', () => {
    conv.ensure();
    conv.ensure();
    expect(conv.loading()).toBe(true);
    list().flush(page(['a', 'b'], 0, 2));
    expect(conv.history().map((item) => item.id)).toEqual(['a', 'b']);
    expect(conv.hasMore()).toBe(true);
    conv.loadMore();
    list('page=1&size=20').flush(page(['b', 'c'], 1, 2));
    expect(conv.history().map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(conv.hasMore()).toBe(false);
    conv.loadMore();
  });

  it('shows the failure of the list and loads it again on request', () => {
    conv.ensure();
    list().flush({ message: 'El asistente de IA no está disponible. Intenta más tarde' }, { status: 503, statusText: 'x' });
    expect(conv.loadFailure()).toBe('El asistente de IA no está disponible. Intenta más tarde');
    expect(conv.loading()).toBe(false);
    conv.ensure();
    conv.load();
    list().flush(page(['a'], 0, 1));
    expect(conv.loadFailure()).toBeNull();
    expect(conv.history()).toHaveLength(1);
  });

  it('opens a conversation and draws the answers from the saved response', () => {
    conv.open('c-1');
    expect(store.opening()).toBe(true);
    http.expectOne(`${url}/agent/conversations/c-1`).flush(detail('c-1', {
      chart: { title: 'Cobertura', unit: '%', labels: ['A'], values: [10] },
    }));
    expect(store.opening()).toBe(false);
    expect(store.activeChatId()).toBe('c-1');
    expect(store.messages().map((message) => message.author)).toEqual(['user', 'agent']);
    expect(store.messages()[1].response?.chart?.title).toBe('Cobertura');
    expect(store.arrived()).toBeNull();
  });

  it('never replays a saved navigation when a conversation is reopened', () => {
    conv.open('c-1');
    http.expectOne(`${url}/agent/conversations/c-1`).flush(detail('c-1', {
      navigation: { destination: 'GROUPS', label: 'Grupos' },
      navigationOptions: [{ destination: 'HOME', label: 'Inicio' }],
    }));
    expect(store.messages()[1].response?.navigation).toBeUndefined();
    expect(store.messages()[1].response?.navigationOptions).toHaveLength(1);
  });

  it('takes the conversation id from the first answer and sends it in the next message', () => {
    store.send('Hola');
    const first = chat();
    expect(first.request.body).toEqual({ message: 'Hola' });
    first.flush({ conversationId: 'c-9', agent: 'general', message: 'Hola' });
    expect(store.activeChatId()).toBe('c-9');
    TestBed.tick();
    expect(conv.history().map((item) => item.title)).toEqual(['Hola']);
    store.send('Sigo');
    const second = chat();
    expect(second.request.body).toEqual({ message: 'Sigo', conversationId: 'c-9' });
    second.flush({ conversationId: 'c-9', agent: 'general', message: 'Ok' });
    expect(conv.history()).toHaveLength(1);
  });

  it('continues a reopened conversation with its id', () => {
    conv.open('c-1');
    http.expectOne(`${url}/agent/conversations/c-1`).flush(detail('c-1'));
    store.send('Sigo');
    const request = chat();
    expect(request.request.body).toEqual({ message: 'Sigo', conversationId: 'c-1' });
    request.flush({ conversationId: 'c-1', agent: 'general', message: 'Ok' });
  });

  it('brings back the last open conversation after a reload, and forgets one that no longer exists', () => {
    conv.open('c-1');
    http.expectOne(`${url}/agent/conversations/c-1`).flush(detail('c-1'));
    boot();
    signIn('ana@kodikalab.test');
    conv.ensure();
    list().flush(page(['c-1'], 0, 1));
    http.expectOne(`${url}/agent/conversations/c-1`).flush(detail('c-1'));
    expect(store.messages()).toHaveLength(2);

    boot();
    signIn('ana@kodikalab.test');
    conv.ensure();
    list().flush(page([], 0, 0));
    http.expectOne(`${url}/agent/conversations/c-1`)
      .flush({ message: 'La conversación no existe' }, { status: 404, statusText: 'x' });
    expect(store.messages()).toEqual([]);
    expect(store.error()).toBeNull();
    expect(localStorage.getItem('kodikalab.agent-last.ana@kodikalab.test')).toBeNull();
  });

  it('starts a new chat without touching the server copy and forgets the last one', () => {
    conv.open('c-1');
    http.expectOne(`${url}/agent/conversations/c-1`).flush(detail('c-1'));
    store.newChat();
    expect(store.messages()).toEqual([]);
    expect(store.activeChatId()).toBeNull();
    expect(localStorage.getItem('kodikalab.agent-last.ana@kodikalab.test')).toBeNull();
  });

  it('renames a conversation and shows the title error of the server', () => {
    conv.ensure();
    list().flush(page(['a', 'b'], 0, 1));
    const done = vi.fn();
    conv.rename('b', '  Nuevo título ', done);
    const request = http.expectOne(`${url}/agent/conversations/b`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ title: 'Nuevo título' });
    request.flush({ ...summary('b'), title: 'Nuevo título' });
    expect(conv.history().map((item) => item.title)).toEqual(['Chat a', 'Nuevo título']);
    expect(done).toHaveBeenCalledOnce();

    conv.rename('b', 'x'.repeat(130));
    http.expectOne(`${url}/agent/conversations/b`).flush(
      { message: 'Datos inválidos', errors: { title: 'El título debe tener entre 1 y 120 caracteres' } },
      { status: 400, statusText: 'x' });
    expect(conv.notice()).toBe('El título debe tener entre 1 y 120 caracteres');
    conv.rename('b', '   ');
    expect(conv.notice()).toBe('Escribe un título para el chat.');
  });

  it('deletes a conversation and clears the screen when it is the open one', () => {
    conv.ensure();
    list().flush(page(['a', 'b'], 0, 1));
    conv.open('a');
    http.expectOne(`${url}/agent/conversations/a`).flush(detail('a'));
    conv.remove('b');
    const request = http.expectOne(`${url}/agent/conversations/b`);
    expect(request.request.method).toBe('DELETE');
    request.flush(null, NO_CONTENT);
    expect(conv.history().map((item) => item.id)).toEqual(['a']);
    expect(store.messages()).toHaveLength(2);

    conv.remove('a');
    http.expectOne(`${url}/agent/conversations/a`).flush(null, NO_CONTENT);
    expect(conv.history()).toEqual([]);
    expect(store.messages()).toEqual([]);
    expect(store.activeChatId()).toBeNull();
  });

  it('drops a conversation the server no longer has and says so', () => {
    conv.ensure();
    list().flush(page(['a'], 0, 1));
    conv.remove('a');
    http.expectOne(`${url}/agent/conversations/a`)
      .flush({ message: 'La conversación no existe' }, { status: 404, statusText: 'x' });
    expect(conv.history()).toEqual([]);
    expect(conv.notice()).toBe('La conversación no existe');
  });

  it('removes the chats that old versions kept in the browser, quietly and without migrating them', () => {
    localStorage.setItem('kodikalab.agent-chats.ana@kodikalab.test', '[{"id":"x"}]');
    localStorage.setItem('kodikalab.agent-chats.luis@kodikalab.test', '[]');
    localStorage.setItem('otra-cosa', '1');
    boot();
    expect(localStorage.getItem('kodikalab.agent-chats.ana@kodikalab.test')).toBeNull();
    expect(localStorage.getItem('kodikalab.agent-chats.luis@kodikalab.test')).toBeNull();
    expect(localStorage.getItem('otra-cosa')).toBe('1');
    expect(conv.history()).toEqual([]);
  });

  it('keeps working when the storage is unavailable', () => {
    const read = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    store.send('Sigue funcionando');
    chat().flush({ conversationId: 'c-1', agent: 'general', message: 'Ok' });
    expect(store.messages()).toHaveLength(2);
    read.mockRestore();
    write.mockRestore();
  });

  it('never shows one account the conversations of another', () => {
    conv.ensure();
    list().flush(page(['a'], 0, 1));
    signIn('luis@kodikalab.test');
    expect(conv.history()).toEqual([]);
    expect(conv.loaded()).toBe(false);
    conv.ensure();
    list().flush(page([], 0, 0));
  });

  it('ignores a list that arrives after the account changed', () => {
    conv.ensure();
    const late = list();
    signIn('luis@kodikalab.test');
    late.flush(page(['a'], 0, 1));
    expect(conv.history()).toEqual([]);
  });

  describe('Done marks of a contest plan', () => {
    const problem = {
      problemId: null, title: 'A', url: 'https://codeforces.com/problemset/problem/1/A', topic: 'x',
      difficulty: '800', reason: 'r', source: 'CODEFORCES' as const,
    };

    it('persist per conversation and problem across a reload', () => {
      store.send('plan');
      chat().flush({ conversationId: 'c-1', agent: 'practice', message: 'ok', problems: [problem] });
      marks.setDone(problem, true);
      expect(marks.isDone(problem)).toBe(true);
      boot();
      signIn('ana@kodikalab.test');
      conv.ensure();
      list().flush(page(['c-1'], 0, 1));
      http.expectOne(`${url}/agent/conversations/c-1`).flush(detail('c-1'));
      expect(marks.isDone(problem)).toBe(true);
      marks.setDone(problem, false);
      expect(marks.isDone(problem)).toBe(false);
      expect(localStorage.getItem('kodikalab.agent-done.ana@kodikalab.test')).toBeNull();
    });

    it('do not leak to another conversation or account', () => {
      store.send('plan');
      chat().flush({ conversationId: 'c-1', agent: 'practice', message: 'ok' });
      marks.setDone(problem, true);
      store.newChat();
      store.send('otro');
      chat().flush({ conversationId: 'c-2', agent: 'practice', message: 'ok' });
      expect(marks.isDone(problem)).toBe(false);
      signIn('luis@kodikalab.test');
      store.send('otro');
      chat().flush({ conversationId: 'c-1', agent: 'practice', message: 'ok' });
      expect(marks.isDone(problem)).toBe(false);
    });

    it('go away with the conversation', () => {
      store.send('plan');
      chat().flush({ conversationId: 'c-1', agent: 'practice', message: 'ok' });
      marks.setDone(problem, true);
      conv.remove('c-1');
      http.expectOne(`${url}/agent/conversations/c-1`).flush(null, NO_CONTENT);
      expect(localStorage.getItem('kodikalab.agent-done.ana@kodikalab.test')).toBeNull();
    });
  });

  describe('errors of a message', () => {
    const fail = (status: number, message: string) => {
      store.send('hola');
      chat().flush({ message, errors: {} }, { status, statusText: 'Error' });
    };

    for (const [status, message, retry] of [
      [504, 'El asistente tardó demasiado en responder. Intenta con una pregunta más concreta.', true],
      [429, 'El proveedor de IA recibió demasiadas consultas. Espera unos segundos e inténtalo de nuevo', true],
      [429, 'Alcanzaste el límite de mensajes. Espera un minuto', true],
      [503, 'El asistente está atendiendo muchas consultas. Intenta de nuevo en unos segundos', true],
      [503, 'El asistente de IA no está disponible. Intenta más tarde', true],
      [403, 'La cuenta no está activa', false],
      [404, 'La conversación no existe', false],
    ] as const) {
      it(`shows the backend message of a ${status} and ${retry ? 'offers' : 'does not offer'} a retry: ${message}`, () => {
        fail(status, message);
        expect(store.error()).toBe(message);
        expect(store.failed()).toBe(retry ? 'hola' : null);
        expect(store.sending()).toBe(false);
        expect(store.draft()).toBe('hola');
      });
    }

    it('explains a client timeout and ends the loading state', () => {
      store.send('hola');
      expect(store.sending()).toBe(true);
      chat().error(new DOMException('signal timed out', 'TimeoutError') as unknown as ProgressEvent);
      expect(store.error()).toBe(TIMEOUT_MESSAGE);
      expect(store.failed()).toBe('hola');
      expect(store.sending()).toBe(false);
    });

    it('ends the loading state when the request is cancelled', () => {
      store.send('hola');
      chat();
      store.reset();
      expect(store.sending()).toBe(false);
    });
  });

  describe('group in context', () => {
    it('is sent by practitioners from /grupos/:id and omitted elsewhere', async () => {
      signIn('pablo@kodikalab.test', 'PRACTICANTE');
      await TestBed.inject(Router).navigateByUrl('/grupos/7');
      store.send('hola');
      const first = chat();
      expect(first.request.body).toEqual({ message: 'hola', teamId: 7 });
      first.flush({ conversationId: 'c-1', agent: 'general', message: 'x' });
      store.newChat();
      await TestBed.inject(Router).navigateByUrl('/inicio');
      store.send('hola');
      const second = chat();
      expect(second.request.body).toEqual({ message: 'hola' });
      second.flush({ conversationId: 'c-2', agent: 'general', message: 'x' });
    });
  });
});
