import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AgentChatStore } from './agent-chat-store';
import { API_URL } from './api';
import { Session } from './session';
import { AgentAction } from './agent-api';

describe('US-19 action confirmation', () => {
  let store: AgentChatStore;
  let http: HttpTestingController;
  let url: string;
  const conversationId = '6d778b44-a0fc-4eb8-bcd1-b6f13f743217';
  const actionId = 'f996dc17-7cd2-4ad1-b5cd-0666e031030f';
  const action = (): AgentAction => ({ actionId, type: 'CREATE_GROUP', summary: 'Crear borrador A', expiresAt: new Date(Date.now()+300000).toISOString(), status: 'PENDING' });
  const offer = (proposal = action()) => {
    store.send('Crea un borrador A');
    http.expectOne(`${url}/agent/chat`).flush({ conversationId, agent: 'actions', message: 'Confirma con el botón', action: proposal });
  };
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const session = TestBed.inject(Session); session.logout();
    session.account.set({ token: 'test', email: 'coach@kodikalab.test', role: 'COACH', expiresAt: Date.now()+60000 });
    TestBed.tick(); store = TestBed.inject(AgentChatStore); http = TestBed.inject(HttpTestingController); url = TestBed.inject(API_URL);
  });
  afterEach(() => { http.verify(); TestBed.inject(Session).logout(); localStorage.clear(); });

  it('preparation and a textual yes never invoke confirmation', () => {
    offer(); store.send('sí, hazlo');
    http.expectOne(`${url}/agent/chat`).flush({ conversationId, agent: 'actions', message: 'Usa el botón' });
    http.expectNone(`${url}/agent/confirm`);
  });
  it('sends only action and conversation ids and prevents double clicks', () => {
    offer(); expect(store.retry(store.messages()[1].id)).toBe(false); store.decide(actionId,'confirm'); store.decide(actionId,'confirm');
    const req = http.expectOne(`${url}/agent/confirm`);
    expect(req.request.body).toEqual({ conversationId, actionId });
    expect(store.actionBusy()).toBe(actionId);
    req.flush({ conversationId, agent: 'actions', message: 'Creado', action: { ...action(), status: 'EXECUTED' } });
    expect(store.messages().at(-1)?.text).toBe('Creado');
    expect(store.retry(store.messages().at(-1)!.id)).toBe(false);
    store.decide(actionId,'confirm'); http.expectNone(`${url}/agent/confirm`);
  });
  it('cancel uses reject and cannot then execute', () => {
    offer(); store.decide(actionId,'reject');
    http.expectOne(`${url}/agent/reject`).flush({ conversationId, agent: 'actions', message: 'Cancelada', action: { ...action(), status: 'CANCELLED' } });
    store.decide(actionId,'confirm'); http.expectNone(`${url}/agent/confirm`);
  });
  it('does not confirm expired actions', () => {
    offer({ ...action(), expiresAt: new Date(Date.now()-1000).toISOString() });
    store.decide(actionId,'confirm'); http.expectNone(`${url}/agent/confirm`);
    expect(store.actionState(store.messages()[1].response!.action!)).toBe('EXPIRED');
  });
  it('keeps an unknown write outcome and retrieves it using the same id', () => {
    offer(); store.decide(actionId,'confirm');
    http.expectOne(`${url}/agent/confirm`).error(new ProgressEvent('error'));
    expect(store.messages()[1].response?.action?.status).toBe('UNKNOWN');
    store.decide(actionId,'confirm'); http.expectNone(`${url}/agent/confirm`);
    store.recover(actionId);
    const recovery = http.expectOne(`${url}/agent/confirm`); expect(recovery.request.body.actionId).toBe(actionId);
    recovery.flush({ conversationId, agent: 'actions', message: 'Ya creado', action: { ...action(), status: 'EXECUTED' } });
    expect(store.messages()[1].response?.action?.status).toBe('EXECUTED');
  });
  it('a failed cancellation must never turn into confirmation', () => {
    offer(); store.decide(actionId,'reject');
    http.expectOne(`${url}/agent/reject`).error(new ProgressEvent('error'));
    store.recover(actionId); http.expectNone(`${url}/agent/confirm`);
  });
  it('old responses cannot appear in a different conversation', () => {
    offer(); store.decide(actionId,'confirm'); const req = http.expectOne(`${url}/agent/confirm`);
    store.newChat(); req.flush({ conversationId, agent: 'actions', message: 'Creado', action: { ...action(), status: 'EXECUTED' } });
    expect(store.messages()).toEqual([]);
  });
  it('session changes cancel the subscription and isolate proposals', () => {
    offer(); store.decide(actionId,'confirm'); const req = http.expectOne(`${url}/agent/confirm`);
    TestBed.inject(Session).logout(); TestBed.tick();
    expect(req.cancelled).toBe(true); expect(store.messages()).toEqual([]);
  });
  it('a new proposal disables the previous card', () => {
    offer(); offer({ ...action(), actionId: 'e5c9d99e-2f34-49c5-9460-48fd6c2b7852' });
    expect(store.actionState(store.messages()[1].response!.action!)).toBe('CANCELLED');
    store.decide(actionId,'confirm'); http.expectNone(`${url}/agent/confirm`);
  });
  it('remembers an unknown outcome before sending a write so a reload cannot offer the action again', () => {
    offer(); store.decide(actionId,'confirm');
    expect(JSON.parse(localStorage.getItem('kodikalab.agent-actions.coach@kodikalab.test')!)[actionId]).toBe('UNKNOWN');
    http.expectOne(`${url}/agent/confirm`).flush({ message: 'Acción no disponible', errors: {} }, { status: 409, statusText: 'Conflict' });
    expect(store.messages()[1].response?.action?.status).toBe('UNKNOWN');
    store.decide(actionId,'confirm'); http.expectNone(`${url}/agent/confirm`);
  });
  it('an action resolved before reopening the conversation cannot be confirmed again', () => {
    offer(); store.decide(actionId,'confirm');
    http.expectOne(`${url}/agent/confirm`).flush({ conversationId, agent: 'actions', message: 'Creado', action: { ...action(), status: 'EXECUTED' } });
    const stored = { conversationId, agent: 'actions', message: 'Confirma con el botón', action: action() };
    store.openDetail({ id: conversationId, title: 't', createdAt: '', updatedAt: '', messages: [
      { id: 1, role: 'USER', content: 'Crea un borrador A', createdAt: '' },
      { id: 2, role: 'ASSISTANT', content: stored.message, response: stored, createdAt: '' },
    ] });
    expect(store.actionState(store.messages()[1].response!.action!)).toBe('EXECUTED');
    store.decide(actionId,'confirm'); http.expectNone(`${url}/agent/confirm`);
  });
  it('a pending action of a reopened conversation continues that same conversation when confirmed', () => {
    const stored = { conversationId, agent: 'actions', message: 'Confirma con el botón', action: action() };
    store.openDetail({ id: conversationId, title: 't', createdAt: '', updatedAt: '', messages: [
      { id: 2, role: 'ASSISTANT', content: stored.message, response: stored, createdAt: '' },
    ] });
    store.decide(actionId,'confirm');
    expect(http.expectOne(`${url}/agent/confirm`).request.body).toEqual({ conversationId, actionId });
  });
});
