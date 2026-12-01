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
    expect(root.textContent).toContain('Crear borrador A');expect(root.textContent).toContain('Caduca');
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
    expect(fixture.nativeElement.textContent).toContain('EXPIRED');expect(fixture.nativeElement.querySelector('.us19-action-card button')).toBeNull();
  });
  it('unknown outcomes offer recovery, not a new write', async () => {
    const fixture=await render(proposal('UNKNOWN'));const root=fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('Consultar resultado');expect(root.textContent).not.toContain('Confirmar acción');
  });
});
