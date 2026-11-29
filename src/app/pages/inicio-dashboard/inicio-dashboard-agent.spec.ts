import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router, RouterOutlet } from '@angular/router';
import { AgentNavigator } from '../../core/agent-navigation';
import { Role } from '../../core/api';
import { Session } from '../../core/session';
import { InicioDashboard } from './inicio-dashboard';

@Component({ imports: [RouterOutlet], template: '<router-outlet />' })
class Host {}

describe('Assisted navigation to the dashboard sections', () => {
  const cases: [Role, string, string][] = [
    ['COACH', 'HOME_PENDING_REQUESTS', 'problemas'],
    ['COACH', 'HOME_WEAK_TOPICS', 'progreso'],
    ['COACH', 'HOME_MY_TEAMS', 'grupos'],
    ['COACH', 'HOME_UPCOMING_CONTESTS', 'competencias'],
    ['PRACTICANTE', 'HOME_RECOMMENDED', 'problemas'],
    ['PRACTICANTE', 'HOME_PROGRESS', 'progreso'],
    ['PRACTICANTE', 'HOME_MY_GROUPS', 'grupos'],
  ];

  for (const [role, key, id] of cases) {
    it(`reveals the rendered #${id} section for ${key}`, async () => {
      Element.prototype.scrollIntoView = () => {};
      TestBed.configureTestingModule({ providers: [
        provideHttpClient(), provideHttpClientTesting(),
        provideRouter([
          { path: 'inicio', component: InicioDashboard, data: { coach: false } },
          { path: 'coach/inicio', component: InicioDashboard, data: { coach: true } },
        ]),
      ] });
      const session = TestBed.inject(Session);
      session.logout();
      session.account.set({ token: 't', email: 'u@kodikalab.test', role, expiresAt: Date.now() + 60_000 });
      const fixture = TestBed.createComponent(Host);
      const root = fixture.nativeElement as HTMLElement;
      document.body.append(root);

      expect(TestBed.inject(AgentNavigator).go(key)).toBe(true);

      await vi.waitFor(() =>
        expect(root.querySelector(`section#${id}`)?.classList).toContain('kl-agent-pulse'));
      expect(TestBed.inject(Router).url).toContain(`#${id}`);
      root.remove();
      session.logout();
    });
  }
});
