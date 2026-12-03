import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { AgentChatStore } from './agent-chat-store';
import { API_URL, Role } from './api';
import { AgentNavigator } from './agent-navigation';
import { Session } from './session';

@Component({ template: '' })
class Blank {}

const PATHS = [
  'inicio', 'coach/inicio', 'grupos', 'ranking', 'coach/ranking', 'perfil', 'coach/perfil', 'perfil/editar',
  'coach/perfil/editar', 'practicante/problemas-asignados', 'coach/problemas-asignados', 'concursos',
  'coach/concursos', 'coach/concursos/nuevo', 'coach/grupos/crear', 'coach/grupos/solicitudes',
  'coach/asignar-problema', 'coach/asignar-problema/configurar', 'coach/rendimiento', 'progreso', 'recursos',
  'asistente', 'coach/asistente', 'coach/competencias',
];

describe('Assisted navigation', () => {
  let navigator: AgentNavigator;
  let session: Session;
  let router: Router;
  let store: AgentChatStore;
  let reducedMotion: boolean;
  let smallScreen: boolean;
  const added: Element[] = [];
  const scrolls: { target: Element; options: ScrollIntoViewOptions }[] = [];

  function signIn(role: Role) {
    session.account.set({ token: 't', email: `${role}@kodikalab.test`, role, expiresAt: Date.now() + 60_000 });
  }

  function render(html: string): HTMLElement {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
    added.push(host);
    return host;
  }

  const arrived = (url: string) => vi.waitFor(() => expect(router.url).toBe(url));
  const settle = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));

  function answer(destination: string) {
    store.send('llévame');
    TestBed.inject(HttpTestingController).expectOne(`${TestBed.inject(API_URL)}/agent/chat`).flush({
      conversationId: 'c', agent: 'navigation', message: 'Listo', navigation: { destination, label: 'ignored' },
    });
    TestBed.tick();
  }

  beforeEach(async () => {
    reducedMotion = false;
    smallScreen = false;
    scrolls.length = 0;
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduced-motion') ? reducedMotion : smallScreen,
      media: query, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(),
      addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    }));
    Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions) {
      scrolls.push({ target: this, options: options as ScrollIntoViewOptions });
    };
    window.confirm = vi.fn(() => true);
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(),
      provideRouter(PATHS.map((path) => ({ path, component: Blank }))),
    ] });
    session = TestBed.inject(Session);
    session.logout();
    router = TestBed.inject(Router);
    store = TestBed.inject(AgentChatStore);
    navigator = TestBed.inject(AgentNavigator);
    signIn('COACH');
    TestBed.tick();
    await router.navigateByUrl('/grupos');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    added.splice(0).forEach((element) => element.remove());
    session.logout();
  });

  it('resolves the same key to the route of the signed-in role', async () => {
    expect(navigator.go('PROFILE')).toBe(true);
    await arrived('/coach/perfil');

    signIn('PRACTICANTE');
    expect(navigator.go('PROFILE')).toBe(true);
    await arrived('/perfil');
  });

  it('keeps the ranking for practitioners and the official results for coaches', async () => {
    expect(navigator.go('RANKING')).toBe(false);
    expect(navigator.go('OFFICIAL_RESULTS')).toBe(true);
    await arrived('/coach/competencias');

    signIn('PRACTICANTE');
    expect(navigator.go('OFFICIAL_RESULTS')).toBe(false);
    expect(navigator.go('RANKING')).toBe(true);
    await arrived('/ranking');
  });

  it('opens the resources for both roles', async () => {
    expect(navigator.go('RESOURCES')).toBe(true);
    await arrived('/recursos');
    signIn('PRACTICANTE');
    expect(navigator.go('RESOURCES')).toBe(true);
  });

  it('ignores unknown keys, other-role keys, URLs and visitors without a session', async () => {
    for (const key of ['NOPE', 'PROGRESS', '/perfil', 'https://evil.test', 'toString', '__proto__']) {
      expect(navigator.go(key)).toBe(false);
    }
    session.logout();
    expect(navigator.go('GROUPS')).toBe(false);
    await settle();
    expect(router.url).toBe('/grupos');
    expect(navigator.trip()).toBeNull();
  });

  it('offers the way back to the previous screen', async () => {
    navigator.go('PROFILE');
    await vi.waitFor(() => expect(navigator.trip()).toEqual({ label: 'Mi perfil' }));

    navigator.back();

    await arrived('/grupos');
    expect(navigator.trip()).toBeNull();
  });

  it('withdraws the notice once the user moves somewhere else', async () => {
    navigator.go('PROFILE');
    await vi.waitFor(() => expect(navigator.trip()).not.toBeNull());

    await router.navigateByUrl('/recursos');

    expect(navigator.trip()).toBeNull();
  });

  it('moves when an answer carries a destination, only once per message', async () => {
    answer('PROFILE');
    await arrived('/coach/perfil');
    await router.navigateByUrl('/grupos');

    store.panelOpen.set(true);
    store.messages.update((list) => [...list]);
    TestBed.tick();
    await settle();

    expect(router.url).toBe('/grupos');
  });

  it('scrolls to the section and pulses it, waiting for it to be rendered', async () => {
    navigator.go('HOME_WEAK_TOPICS');
    await arrived('/coach/inicio#progreso');
    await settle(120);
    const section = render('<section id="progreso"></section>').firstElementChild!;

    await vi.waitFor(() => expect(section.classList).toContain('kl-agent-pulse'));
    expect(scrolls.at(-1)).toEqual({ target: section, options: { behavior: 'smooth', block: 'start' } });
  });

  it('highlights again when the user is already on that screen', async () => {
    const section = render('<section id="grupos"></section>').firstElementChild!;
    await router.navigateByUrl('/coach/inicio#grupos');

    expect(navigator.go('HOME_MY_TEAMS')).toBe(true);

    await vi.waitFor(() => expect(section.classList).toContain('kl-agent-pulse'));
    expect(navigator.trip()).toBeNull();
  });

  it('scrolls without animation or pulse when reduced motion is requested', async () => {
    reducedMotion = true;
    const section = render('<section id="progreso"></section>').firstElementChild!;

    navigator.go('HOME_WEAK_TOPICS');

    await vi.waitFor(() => expect(scrolls.length).toBe(1));
    expect(scrolls[0].options.behavior).toBe('auto');
    expect(section.classList).not.toContain('kl-agent-pulse');
  });

  it('gives up quietly on a section that never appears', async () => {
    vi.useFakeTimers();
    try {
      navigator.go('HOME_WEAK_TOPICS');
      await vi.advanceTimersByTimeAsync(10_000);
      expect(router.url).toBe('/coach/inicio#progreso');
      const late = render('<section id="progreso"></section>').firstElementChild!;
      await vi.advanceTimersByTimeAsync(10_000);
      expect(scrolls).toEqual([]);
      expect(late.classList).not.toContain('kl-agent-pulse');
    } finally {
      vi.useRealTimers();
    }
  });

  it('minimizes the floating panel on small screens', async () => {
    smallScreen = true;
    store.panelOpen.set(true);

    navigator.go('PROFILE');

    await vi.waitFor(() => expect(store.panelOpen()).toBe(false));
  });

  it('keeps the conversation at hand when leaving the assistant page on a wide screen', async () => {
    await router.navigateByUrl('/coach/asistente');

    navigator.go('PROFILE');

    await vi.waitFor(() => expect(store.panelOpen()).toBe(true));
  });

  describe('last chart', () => {
    const withChart = () => store.messages.set([{
      id: 1, author: 'agent', text: 'Cobertura',
      response: { conversationId: 'c', agent: 'coach', message: 'Cobertura',
        chart: { title: 'Cobertura', unit: '%', labels: ['DP'], values: [40] } },
    }]);

    it('returns false when the conversation has no chart', () => {
      expect(navigator.go('LAST_CHART')).toBe(false);
      expect(store.panelOpen()).toBe(false);
    });

    it('opens the panel and reveals the most recent chart without changing screen', async () => {
      withChart();
      const charts = render('<figure data-agent-chart></figure><figure data-agent-chart></figure>').children;

      expect(navigator.go('LAST_CHART')).toBe(true);

      expect(store.panelOpen()).toBe(true);
      await vi.waitFor(() => expect(charts[1].classList).toContain('kl-agent-pulse'));
      expect(charts[0].classList).not.toContain('kl-agent-pulse');
      expect(router.url).toBe('/grupos');
    });

    it('stays on the assistant page without opening the panel', async () => {
      await router.navigateByUrl('/coach/asistente');
      withChart();

      expect(navigator.go('LAST_CHART')).toBe(true);

      expect(store.panelOpen()).toBe(false);
    });
  });

  describe('unsaved changes', () => {
    const screens: [string, string][] = [
      ['/coach/perfil/editar', '<form class="ng-dirty"></form>'],
      ['/coach/concursos/nuevo', '<app-problem-picker><table><tbody><tr></tr></tbody></table></app-problem-picker>'],
      ['/coach/asignar-problema', '<aside aria-label="Problemas seleccionados"><ul><li></li></ul></aside>'],
      ['/coach/asignar-problema/configurar', ''],
      ['/grupos', '<textarea>Hola coach</textarea>'],
    ];

    for (const [url, html] of screens) {
      it(`asks before leaving ${url} and stays when declined`, async () => {
        await router.navigateByUrl(url);
        render(html);
        window.confirm = vi.fn(() => false);

        expect(navigator.go('PROFILE')).toBe(false);

        expect(window.confirm).toHaveBeenCalledOnce();
        await settle();
        expect(router.url).toBe(url);
      });
    }

    it('moves once the user confirms', async () => {
      await router.navigateByUrl('/coach/perfil/editar');
      render('<form class="ng-dirty"></form>');

      expect(navigator.go('GROUPS')).toBe(true);

      await arrived('/grupos');
      expect(window.confirm).toHaveBeenCalledOnce();
    });

    it('does not ask for untouched screens, catalog filters or the chat box', async () => {
      await router.navigateByUrl('/coach/asignar-problema');
      render('<form class="ng-dirty"></form><aside aria-label="Problemas seleccionados"><ul></ul></aside>');
      navigator.go('GROUPS');
      await arrived('/grupos');
      render('<app-agent-panel><textarea>borrador</textarea></app-agent-panel>');
      navigator.go('PROFILE');
      await arrived('/coach/perfil');

      expect(window.confirm).not.toHaveBeenCalled();
    });

    it('does not ask when moving between steps of the same assignment', async () => {
      await router.navigateByUrl('/coach/asignar-problema/configurar');

      navigator.go('ASSIGN_PROBLEMS');

      await arrived('/coach/asignar-problema');
      expect(window.confirm).not.toHaveBeenCalled();
    });

    it('also asks before going back', async () => {
      navigator.go('GROUP_REQUESTS');
      await vi.waitFor(() => expect(navigator.trip()?.label).toBe('Solicitudes'));
      render('<textarea>mensaje</textarea>');
      window.confirm = vi.fn(() => false);

      navigator.back();
      await settle();

      expect(router.url).toBe('/coach/grupos/solicitudes');
      expect(navigator.trip()).not.toBeNull();
    });
  });
});
