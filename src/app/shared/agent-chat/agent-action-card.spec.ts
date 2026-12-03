import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { AgentChat } from './agent-chat';
import { provideRouter } from '@angular/router';
import { Session } from '../../core/session';
import { AgentChatStore } from '../../core/agent-chat-store';
import { AgentAction } from '../../core/agent-api';

describe('US-19 action card', () => {
  const proposal = (status: AgentAction['status'] = 'PENDING'): AgentAction => ({ actionId: 'a', type: 'CREATE_GROUP', summary: 'Crear borrador A', expiresAt: new Date(Date.now()+300000).toISOString(), status });
  beforeEach(() => { localStorage.clear(); TestBed.configureTestingModule({ providers: [provideRouter([]),provideHttpClient(),provideHttpClientTesting()] }); TestBed.inject(Session).account.set({token:'test',email:'p@kodikalab.test',role:'PRACTICANTE',expiresAt:Date.now()+60000}); });
  afterEach(()=> { TestBed.inject(Session).logout(); localStorage.clear(); });
  async function render(action = proposal()) {
    TestBed.inject(AgentChatStore).messages.set([{id:1,author:'agent',text:'Propuesta',response:{conversationId:'c',agent:'actions',message:'Propuesta',action}}]);const fixture=TestBed.createComponent(AgentChat);await fixture.whenStable();return fixture;
  }
  it('displays the deterministic summary, expiration and both buttons', async () => {
    const fixture=await render();const root=fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Crear borrador A');expect(root.textContent).toContain('Vence en 4 min');
    expect(root.querySelectorAll('.us19-action-card button').length).toBe(2);
    const decide=vi.spyOn(TestBed.inject(AgentChatStore),'decide');(root.querySelector('.us19-action-card button') as HTMLButtonElement).click();
    expect(decide).toHaveBeenCalledWith('a','confirm');
  });
  it('disables both buttons during execution', async () => {
    TestBed.inject(AgentChatStore).actionBusy.set('a');const fixture=await render();
    expect([...fixture.nativeElement.querySelectorAll('.us19-action-card button')].every((b: HTMLButtonElement)=>b.disabled)).toBe(true);
  });
  it('does not offer execution for terminal or expired proposals', async () => {
    for(const status of ['EXECUTED','CANCELLED','FAILED'] as const) {
      const fixture=await render(proposal(status));expect(fixture.nativeElement.querySelector('.us19-action-card button')).toBeNull();fixture.destroy();
    }
    const fixture=await render({ ...proposal(), expiresAt: new Date(Date.now()-1000).toISOString() });
    expect(fixture.nativeElement.textContent).toContain('Vencida');expect(fixture.nativeElement.querySelector('.us19-action-card button')).toBeNull();
  });
  it('speaks Spanish and never prints raw types, states or dates', async () => {
    const titles = { JOIN_GROUP: 'Unirte a un grupo', CREATE_GROUP: 'Crear grupo', OFFICIAL_RESULT: 'Registrar resultado oficial' };
    for (const [type, title] of Object.entries(titles)) {
      const action = { ...proposal(), type };
      const fixture = await render(action);
      const text = (fixture.nativeElement as HTMLElement).querySelector('.us19-action-card')!.textContent!;
      expect(text).toContain(title);
      expect(text).toContain('Pendiente');
      expect(text).not.toContain(type);
      expect(text).not.toContain('PENDING');
      expect(text).not.toContain(action.expiresAt);
      fixture.destroy();
    }
  });
  it('humanizes the enums the summary carries', async () => {
    const fixture = await render({ ...proposal(), summary: 'Crear borrador «PUBLICO». Visibilidad: PROTEGIDO. Nivel: no indicado.' });
    expect(fixture.nativeElement.textContent).toContain('Crear borrador «PUBLICO». Visibilidad: protegido.');
  });
  it('names every state in Spanish', async () => {
    const labels = { EXECUTED: 'Completada', CANCELLED: 'Cancelada', FAILED: 'Fallida', UNKNOWN: 'Sin comprobar' } as const;
    for (const [status, label] of Object.entries(labels)) {
      const fixture = await render(proposal(status as AgentAction['status']));
      expect(fixture.nativeElement.querySelector('[data-action-state]').textContent.trim()).toBe(label);
      fixture.destroy();
    }
  });
  it('counts the expiry down live and ends as expired without buttons', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const fixture = await render({ ...proposal(), expiresAt: new Date(Date.now() + 90_000).toISOString() });
      const root = fixture.nativeElement as HTMLElement;
      expect(root.textContent).toContain('Vence en 1 min');
      vi.advanceTimersByTime(45_000); await fixture.whenStable();
      expect(root.textContent).toContain('Vence en 45 s');
      vi.advanceTimersByTime(46_000); await fixture.whenStable();
      expect(root.textContent).toContain('Vencida');
      expect(root.textContent).not.toContain('Vence en');
      expect(root.querySelector('.us19-action-card button')).toBeNull();
    } finally { vi.useRealTimers(); }
  });
  it('links to the page of what was done, only after success', async () => {
    const cases = [
      ['JOIN_GROUP', 'Grupo «A» (#12): ingreso directo.', '/grupos/12'],
      ['CREATE_GROUP', 'Crear borrador «A».', '/grupos'],
      ['OFFICIAL_RESULT', 'Registrar resultado CONFIRMADO de «B» (#3).', '/coach/competencias'],
    ] as const;
    for (const [type, summary, href] of cases) {
      const done = await render({ ...proposal('EXECUTED'), type, summary });
      expect(done.nativeElement.querySelector('.us19-action-card a').getAttribute('href')).toBe(href);
      done.destroy();
      const pending = await render({ ...proposal(), type, summary });
      expect(pending.nativeElement.querySelector('.us19-action-card a')).toBeNull();
      pending.destroy();
    }
  });
  it('humanizes the membership state of an operation result', async () => {
    TestBed.inject(AgentChatStore).messages.set([{ id: 1, author: 'agent', operationResult: true, text: 'Operación completada para el grupo #12. Estado de membresía: PENDIENTE.' }]);
    const fixture = TestBed.createComponent(AgentChat); await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Estado de membresía: pendiente.');
  });
  it('unknown outcomes offer recovery, not a new write', async () => {
    const fixture=await render(proposal('UNKNOWN'));const root=fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Consultar resultado');expect(root.textContent).not.toContain('Confirmar acción');
  });
});
