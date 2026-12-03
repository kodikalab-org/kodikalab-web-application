import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { AgentChatStore } from '../../core/agent-chat-store';
import { AgentNavigator } from '../../core/agent-navigation';
import { RecommendationHandoff } from '../../core/recommendation-handoff';
import { API_URL, Role } from '../../core/api';
import { Session } from '../../core/session';
import { AgentChat } from './agent-chat';
import { AgentConversations } from './agent-conversations';

describe('Agent chat', () => {
  let session: Session;
  let http: HttpTestingController;
  let url: string;

  const listed = (request: { url: string }) => request.url === `${url}/agent/conversations`;

  /** The chat asks for the first page of conversations as soon as it exists. */
  async function render(role: Role, conversations: unknown[] = []) {
    session.account.set({ token: 't', email: 'u@kodikalab.test', role, expiresAt: Date.now() + 60_000 });
    TestBed.tick();
    const fixture = TestBed.createComponent(AgentChat);
    http.expectOne(listed).flush({
      content: conversations, page: 0, size: 20, totalElements: conversations.length, totalPages: 1,
    });
    await fixture.whenStable();
    return fixture;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    session = TestBed.inject(Session);
    session.logout();
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
  });
  afterEach(() => {
    // The topics of the selected team are asked for when the coach has one.
    http.match((request) => request.url.includes('/analytics/teams/')).forEach((request) => request.flush({ topics: [] }));
    http.verify();
    session.logout();
    localStorage.clear();
  });

  it('preselects the first coach team that has members', async () => {
    await render('COACH');
    http.expectOne(`${url}/teams/me`).flush([
      { groupId: 4, name: 'Sin gente', activeMembers: 0 },
      { groupId: 10, name: 'Grupo Demo', activeMembers: 1 },
    ]);
    expect(TestBed.inject(AgentChatStore).teamId()).toBe(10);
  });

  it('lays the composer out so the buttons can never squeeze the message box', async () => {
    const fixture = await render('PRACTICANTE');
    const form = (fixture.nativeElement as HTMLElement).querySelector('form.kl-agent-composer')!;
    const box = form.querySelector('textarea')!;
    expect(box.classList).toContain('kl-agent-input');
    // The width of the box is decided by the container query in styles.css, not by a flex utility.
    expect(box.classList).not.toContain('flex-1');
    const send = form.querySelector('button[type="submit"]')!;
    expect(send.classList).toContain('kl-agent-send');
    expect(send.getAttribute('aria-label')).toBe('Enviar');
    expect(send.querySelector('.kl-agent-send-label')?.textContent?.trim()).toBe('Enviar');
  });

  it('grows the box by hand where the browser cannot size it to its content', async () => {
    vi.stubGlobal('CSS', { supports: () => false });
    const height = vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockReturnValue(66);
    try {
      const fixture = await render('PRACTICANTE');
      TestBed.inject(AgentChatStore).draft.set('una\ndos\ntres');
      await fixture.whenStable();
      expect((fixture.nativeElement as HTMLElement).querySelector('textarea')!.style.height).toBe('66px');
    } finally {
      height.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('does not ask a practitioner for a team', async () => {
    const fixture = await render('PRACTICANTE');
    http.expectNone(`${url}/teams/me`);
    expect((fixture.nativeElement as HTMLElement).querySelector('mat-select')).toBeNull();
  });

  it('draws the figures and problem cards exactly as the server sends them', async () => {
    const fixture = await render('PRACTICANTE');
    TestBed.inject(AgentChatStore).send('Recomienda');
    http.expectOne(`${url}/agent/chat`).flush({
      conversationId: 'c', agent: 'insights', message: 'Mira las propuestas',
      chart: { title: 'Cobertura por tema', unit: '%', labels: ['graphs', 'dp'], values: [0, 33.33] },
      problems: [{ problemId: null, title: 'Badge', url: 'https://codeforces.com/problemset/problem/1020/B',
        topic: 'graphs', difficulty: '1000', reason: 'Tema graphs', source: 'CODEFORCES' }],
    });
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.textContent).toContain('Mira las propuestas');
    expect(root.textContent).toContain('33.33%');
    const link = root.querySelector<HTMLAnchorElement>('a[target="_blank"]')!;
    expect(link.href).toBe('https://codeforces.com/problemset/problem/1020/B');
    expect(link.rel).toContain('noopener');
    expect(root.textContent).toContain('Codeforces');
  });

  async function answer(extra: Record<string, unknown>) {
    const fixture = await render('PRACTICANTE');
    TestBed.inject(AgentChatStore).send('Consulta');
    http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'insights', message: 'Listo', ...extra });
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const widths = (root: HTMLElement) =>
    Array.from(root.querySelectorAll<HTMLElement>('figure .kl-bar')).map((bar) => bar.style.width);

  it('keeps chart bars within 0-100 and never prints missing values', async () => {
    const root = await answer({
      chart: { title: 'Cobertura', unit: '%', labels: ['negative', 'empty', 'over', 'missing'], values: [-5, null, 140] },
    });
    expect(widths(root)).toEqual(['0%', '0%', '100%', '0%']);
    expect(root.querySelector('figure')!.textContent).not.toMatch(/null|undefined|NaN/);
    expect(root.querySelector('figure')!.textContent).toContain('Sin dato');
  });

  it('scales count charts when one of the values is missing', async () => {
    const root = await answer({ chart: { title: 'Resueltos', unit: '', labels: ['dp', 'graphs'], values: [4] } });
    expect(widths(root)).toEqual(['100%', '0%']);
  });

  it('says there is no data instead of drawing an empty chart', async () => {
    const root = await answer({ chart: { title: 'Cobertura', unit: '%', labels: [], values: [] } });
    expect(root.querySelector('figure')!.textContent).toContain('Sin datos para mostrar.');
  });

  it('says that the team list failed and lets the coach retry it', async () => {
    const fixture = await render('COACH');
    const root = fixture.nativeElement as HTMLElement;
    http.expectOne(`${url}/teams/me`).flush('', { status: 503, statusText: 'Unavailable' });
    await fixture.whenStable();
    expect(root.textContent).toContain('No pudimos cargar tus grupos');
    [...root.querySelectorAll('button')].find((b) => b.textContent!.includes('Reintentar'))!.click();
    http.expectOne(`${url}/teams/me`).flush([{ groupId: 10, name: 'Grupo Demo', activeMembers: 1 }]);
    await fixture.whenStable();
    expect(root.textContent).not.toContain('No pudimos cargar tus grupos');
    expect(TestBed.inject(AgentChatStore).teamId()).toBe(10);
  });

  const rec = (problemId: number | null, title: string, topic: string, difficulty: string | null, extra = {}) => ({
    problemId, title, topic, difficulty, reason: `Motivo ${title}`, source: 'CODEFORCES',
    url: `https://codeforces.com/problemset/problem/1/${title}`, ...extra,
  });
  const button = (root: HTMLElement, text: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent!.trim() === text)!;
  const texts = (root: HTMLElement, selector: string) =>
    [...root.querySelectorAll(selector)].map((item) => item.textContent!.trim());

  async function start(role: Role, extra: Record<string, unknown>) {
    const fixture = await render(role);
    if (role === 'COACH') http.expectOne(`${url}/teams/me`).flush([]);
    TestBed.inject(AgentChatStore).send('Consulta');
    http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'practice', message: 'Listo', ...extra });
    await fixture.whenStable();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  it('groups the cards by topic in server order and sorts each group by difficulty', async () => {
    const { root } = await start('PRACTICANTE', {
      problems: [rec(1, 'C', 'Grafos', '1500'), rec(2, 'X', 'DP', null), rec(3, 'A', 'Grafos', '900'),
        rec(4, 'Y', 'DP', '800')],
    });
    expect(texts(root, '[data-group] > h3')).toEqual(['Grafos', 'DP']);
    expect(texts(root, '[data-problem-title]')).toEqual(['A', 'C', 'Y', 'X']);
    expect(root.textContent).toContain('Motivo A');
    expect(root.textContent).toContain('Codeforces');
  });

  it('offers a practitioner to solve and copy only safe links', async () => {
    const { root } = await start('PRACTICANTE', {
      problems: [rec(1, 'A', 'dp', '800'), rec(2, 'B', 'dp', '900', { url: 'javascript:alert(1)' })],
    });
    expect(root.querySelectorAll('a[data-solve]').length).toBe(1);
    expect(texts(root, 'button').filter((text) => text === 'Copiar enlace').length).toBe(1);
    expect(root.querySelector('a[href^="javascript"]')).toBeNull();
    expect(root.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('hands the problems the coach checked to the assignment screen', async () => {
    const { fixture, root } = await start('COACH', {
      problems: [rec(1, 'A', 'dp', '800'), rec(null, 'B', 'dp', '900')],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(AgentChatStore).panelOpen.set(true);
    const assign = () => button(root, `Asignar seleccionados (${root.querySelectorAll('input:checked').length})`);
    expect(assign().disabled).toBe(true);
    root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[1].click();
    await fixture.whenStable();
    assign().click();
    await fixture.whenStable();
    expect(TestBed.inject(RecommendationHandoff).take().map((item) => item.title)).toEqual(['B']);
    expect(navigate).toHaveBeenCalledWith(['/coach/asignar-problema']);
    expect(TestBed.inject(AgentChatStore).panelOpen()).toBe(false);
    expect(root.querySelector('a[data-solve]')).toBeNull();
  });

  it('shows a contest plan by stage and keeps the progress when the chat is reopened', async () => {
    const { fixture, root } = await start('PRACTICANTE', {
      problems: [rec(1, 'Hard', 'dp', '1700', { stage: 'CHALLENGE' }), rec(2, 'Easy', 'dp', '800', { stage: 'WARMUP' }),
        rec(3, 'Mid', 'graphs', '1200', { stage: 'LEVEL' })],
    });
    expect(texts(root, '[data-group] > h3')).toEqual(['Calentamiento', 'Tu nivel', 'Desafío']);
    root.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    await fixture.whenStable();
    fixture.destroy();
    const reopened = TestBed.createComponent(AgentChat);
    await reopened.whenStable();
    const boxes = (reopened.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect([...boxes].map((box) => box.checked)).toEqual([true, false, false]);
  });

  it('says when no problem matched', async () => {
    const { root } = await start('PRACTICANTE', { problems: [] });
    expect(root.textContent).toContain('No encontré problemas');
  });

  it('formats the answer without ever turning its text into markup', async () => {
    const { root } = await start('PRACTICANTE', {
      message: '**Hola** <img src=x onerror=alert(1)>\n\n- uno\n\n```cpp\n<script>x</script>\n```',
    });
    const log = root.querySelector('[role="log"]')!;
    expect(log.querySelector('strong')!.textContent).toBe('Hola');
    // The assistant's avatar is outside the bubble; nothing inside it may come from markup in the text.
    expect(log.querySelector('[data-message]')!.querySelectorAll('img, script').length).toBe(0);
    expect(log.querySelectorAll('script, img:not([src^="images/agent/"])').length).toBe(0);
    expect(log.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(log.querySelector('pre')!.textContent).toBe('<script>x</script>');
    expect(texts(root, 'ul li')).toContain('uno');
  });

  it('copies the answer and the code, and says so when the clipboard is not available', async () => {
    const message = 'Mira:\n```\nx = 1\n```';
    const { fixture, root } = await start('PRACTICANTE', { message });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    root.querySelector<HTMLButtonElement>('button[aria-label="Copiar código"]')!.click();
    expect(writeText).toHaveBeenLastCalledWith('x = 1');
    root.querySelector<HTMLButtonElement>('button[aria-label="Copiar respuesta"]')!.click();
    expect(writeText).toHaveBeenLastCalledWith(message);
    await fixture.whenStable();
    expect(root.textContent).toContain('Copiado');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    root.querySelector<HTMLButtonElement>('button[aria-label="Copiar código"]')!.click();
    await fixture.whenStable();
    expect(root.textContent).toContain('No se pudo copiar');
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('retries an answer and a failed message', async () => {
    const { fixture, root } = await start('PRACTICANTE', {});
    root.querySelector<HTMLButtonElement>('button[aria-label="Reintentar respuesta"]')!.click();
    const again = http.expectOne(`${url}/agent/chat`);
    expect(again.request.body.message).toBe('Consulta');
    again.error(new ProgressEvent('error'));
    await fixture.whenStable();
    button(root, 'Reintentar envío').click();
    http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'general', message: 'Ok' });
  });

  it('offers the ambiguous destinations as buttons and says when one cannot be opened', async () => {
    const { fixture, root } = await start('PRACTICANTE', {
      navigationOptions: [{ destination: 'PROGRESS', label: 'Mi progreso' }],
    });
    const go = vi.spyOn(TestBed.inject(AgentNavigator), 'go').mockReturnValue(false);
    button(root, 'Mi progreso').click();
    expect(go).toHaveBeenCalledWith('PROGRESS');
    await fixture.whenStable();
    expect(root.textContent).toContain('No pude abrir');
  });

  it('draws headings, tables and links of an answer as real elements', async () => {
    const { root } = await start('PRACTICANTE', {
      message: '## Plan\n\n| Tema | Meta |\n|---|---|\n| DP | 3 |\n\n> Practica a diario\n\n[Guía](https://example.test/g)',
    });
    const bubble = root.querySelector('[data-message]')!;
    expect(bubble.querySelector('h3')!.textContent!.trim()).toBe('Plan');
    expect(texts(root, '[data-message] th')).toEqual(['Tema', 'Meta']);
    expect(texts(root, '[data-message] td')).toEqual(['DP', '3']);
    expect(bubble.querySelector('blockquote')!.textContent).toContain('Practica a diario');
    const link = bubble.querySelector<HTMLAnchorElement>('a[href="https://example.test/g"]')!;
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });

  describe('on the full page, artifacts open in a side panel', () => {
    const chart = { title: 'Resueltos', unit: '', labels: ['dp'], values: [5] };
    const panel = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-artifact-panel]');
    const card = (root: HTMLElement, kind: string) =>
      root.querySelector<HTMLButtonElement>('[data-artifact-card="' + kind + '"]')!;

    async function onPage(extra: Record<string, unknown>) {
      const fixture = await render('PRACTICANTE');
      fixture.componentRef.setInput('page', true);
      await fixture.whenStable();
      TestBed.inject(AgentChatStore).send('Consulta');
      http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'practice', message: 'Listo', ...extra });
      await fixture.whenStable();
      return { fixture, root: fixture.nativeElement as HTMLElement };
    }

    it('shows a card instead of the chart and the problems, and keeps the chart reachable by navigation', async () => {
      const { root } = await onPage({ chart, problems: [rec(1, 'A', 'dp', '800')] });

      expect(root.querySelector('[data-message] figure')).toBeNull();
      expect(root.querySelector('[data-message] [data-problem-title]')).toBeNull();
      expect(card(root, 'chart').textContent).toContain('Resueltos');
      expect(card(root, 'problems').textContent).toContain('1 problema');
      expect(card(root, 'chart').hasAttribute('data-agent-chart')).toBe(true);
    });

    it('opens the chosen artifact, switches with tabs and closes with the button or Escape', async () => {
      const { fixture, root } = await onPage({ chart, problems: [rec(1, 'A', 'dp', '800')] });
      expect(panel(root)).toBeNull();

      card(root, 'problems').click();
      await fixture.whenStable();
      expect(panel(root)!.querySelector('[data-problem-title]')!.textContent).toBe('A');
      expect(card(root, 'problems').getAttribute('aria-expanded')).toBe('true');

      const tabs = panel(root)!.querySelectorAll<HTMLButtonElement>('[role="tab"]');
      expect(tabs.length).toBe(2);
      tabs[0].click();
      await fixture.whenStable();
      expect(panel(root)!.querySelector('figure')!.textContent).toContain('Resueltos');
      // Only the card is marked, so navigating to the last chart never lands on an older panel.
      expect(panel(root)!.querySelector('[data-agent-chart]')).toBeNull();

      panel(root)!.querySelector<HTMLButtonElement>('button[aria-label="Cerrar panel"]')!.click();
      await fixture.whenStable();
      expect(panel(root)).toBeNull();

      card(root, 'chart').click();
      await fixture.whenStable();
      panel(root)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await fixture.whenStable();
      expect(panel(root)).toBeNull();
    });

    it('offers a long code block in the panel and keeps short ones only in the message', async () => {
      const long = Array.from({ length: 10 }, (_, i) => 'x' + i + ' = ' + i).join('\n');
      const { fixture, root } = await onPage({ message: '```py\n' + long + '\n```\n\n```py\ny = 1\n```' });
      const open = root.querySelectorAll<HTMLButtonElement>('button[aria-label="Abrir código en el panel"]');
      expect(open.length).toBe(1);

      open[0].click();
      await fixture.whenStable();
      expect(panel(root)!.querySelector('pre')!.textContent).toBe(long);
    });

    it('opens the new artifact by itself only on a wide screen', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('min-width'), media: query, onchange: null,
        addListener: vi.fn(), removeListener: vi.fn(),
        addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
      }));
      const { root } = await onPage({ chart });
      expect(panel(root)).not.toBeNull();
      vi.unstubAllGlobals();
    });

    it('closes the panel when the conversation changes', async () => {
      const { fixture, root } = await onPage({ chart });
      card(root, 'chart').click();
      await fixture.whenStable();

      TestBed.inject(AgentChatStore).newChat();
      await fixture.whenStable();
      expect(panel(root)).toBeNull();
    });
  });

  it('marks the chart so the assistant can scroll to it', async () => {
    const { root } = await start('PRACTICANTE', { chart: { title: 'C', unit: '%', labels: ['dp'], values: [5] } });
    expect(root.querySelector('figure[data-agent-chart]')).not.toBeNull();
  });

  it('sends one complete request built from the criteria', async () => {
    const fixture = await render('PRACTICANTE');
    const root = fixture.nativeElement as HTMLElement;
    const choose = (name: string, value: string) => {
      const select = root.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!;
      select.value = value;
      select.dispatchEvent(new Event('change'));
    };
    choose('goal', 'contest');
    choose('topic', 'Grafos');
    choose('difficulty', '800-1000');
    button(root, 'Pedir').click();
    const request = http.expectOne(`${url}/agent/chat`);
    expect(request.request.body.message).toBe(
      'Prepárame un plan para un concurso, con calentamiento, problemas de mi nivel y desafíos, ' +
      'sobre el tema Grafos, con dificultad entre 800 y 1000.');
    await fixture.whenStable();
    expect(button(root, 'Pedir').disabled).toBe(true);
    request.flush({ conversationId: 'c', agent: 'practice', message: 'Ok' });
  });

  it('gives a coach its own suggestions and no goal selector', async () => {
    const fixture = await render('COACH');
    http.expectOne(`${url}/teams/me`).flush([]);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('select[name="goal"]')).toBeNull();
    // The staged contest plan only exists for practitioners.
    expect(root.querySelector('app-agent-suggestions')?.textContent).not.toContain('plan de concurso');
    button(root, 'Recomiéndame problemas para que practique mi grupo').click();
    const request = http.expectOne(`${url}/agent/chat`);
    expect(request.request.body.message).toBe('Recomiéndame problemas para que practique mi grupo');
    request.flush({ conversationId: 'c', agent: 'practice', message: 'Ok' });
  });

  it('opens with a welcome and no history, which appears once the conversation starts', async () => {
    localStorage.clear();
    const fixture = await render('PRACTICANTE');
    fixture.componentRef.setInput('page', true);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('¿En qué puedo ayudarte hoy?');
    expect(root.querySelector('aside')).toBeNull();
    TestBed.inject(AgentChatStore).send('Hola');
    await fixture.whenStable();
    expect(root.querySelector('aside app-agent-history')).not.toBeNull();
    expect(root.textContent).not.toContain('¿En qué puedo ayudarte hoy?');
    http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'general', message: 'Hola' });
    localStorage.clear();
  });

  it('shows a loader on the message being sent and on the answer being generated', async () => {
    const fixture = await render('PRACTICANTE');
    const root = fixture.nativeElement as HTMLElement;
    TestBed.inject(AgentChatStore).send('Hola');
    await fixture.whenStable();
    expect(root.querySelector('[data-sending]')!.textContent).toContain('Enviando');
    expect(root.querySelector('[data-generating]')!.textContent).toContain('Generando respuesta');
    http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'general', message: 'Hola' });
    await fixture.whenStable();
    expect(root.querySelector('[data-sending], [data-generating]')).toBeNull();
  });

  it('prepares a message instead of sending a request that still needs a detail', async () => {
    const fixture = await render('PRACTICANTE');
    const root = fixture.nativeElement as HTMLElement;
    button(root, 'Explícame un algoritmo').click();
    await fixture.whenStable();
    http.expectNone(`${url}/agent/chat`);
    expect(TestBed.inject(AgentChatStore).draft()).toBe('Explícame cómo funciona este algoritmo: ');
  });

  it('inserts a code block without losing what was written', async () => {
    const fixture = await render('PRACTICANTE');
    const root = fixture.nativeElement as HTMLElement;
    const store = TestBed.inject(AgentChatStore);
    store.draft.set('Mira mi código');
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('[aria-label="Insertar bloque de código"]')!.click();
    const fence = String.fromCharCode(96).repeat(3);
    expect(store.draft()).toBe(['Mira mi código', fence, '', fence].join(String.fromCharCode(10)));
  });
  describe('conversations kept by the server', () => {
    const chats = [
      { id: 'a', title: 'Primero', createdAt: '2026-11-29T19:00:00Z', updatedAt: '2026-11-29T19:00:00Z' },
      { id: 'b', title: 'Segundo', createdAt: '2026-11-29T18:00:00Z', updatedAt: '2026-11-29T18:00:00Z' },
    ];
    const openList = async (fixture: { whenStable(): Promise<unknown>; nativeElement: unknown }) => {
      const root = fixture.nativeElement as HTMLElement;
      root.querySelector<HTMLButtonElement>('[data-chats-toggle]')!.click();
      await fixture.whenStable();
      return root;
    };

    it('lists them and opens one with its saved answers', async () => {
      const fixture = await render('PRACTICANTE', chats);
      const root = await openList(fixture);
      expect(texts(root, '[data-chat]')).toEqual(['Primero', 'Segundo']);
      root.querySelector<HTMLButtonElement>('[data-chat]')!.click();
      http.expectOne(`${url}/agent/conversations/a`).flush({
        ...chats[0],
        messages: [
          { id: 1, role: 'USER', content: 'Hola', createdAt: 'x' },
          { id: 2, role: 'ASSISTANT', content: 'Te saludo', createdAt: 'x',
            response: { conversationId: 'a', agent: 'general', message: 'Te saludo',
              chart: { title: 'Cobertura', unit: '%', labels: ['dp'], values: [5] } } },
        ],
      });
      await fixture.whenStable();
      const log = root.querySelector('[role="log"]')!.textContent!;
      expect(log).toContain('Hola');
      expect(log).toContain('Te saludo');
      expect(root.querySelector('figure')).not.toBeNull();
    });

    it('answers a plain question as before', async () => {
      const fixture = await render('PRACTICANTE');
      TestBed.inject(AgentChatStore).send('¿Qué es una cola?');
      http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'general', message: 'Una estructura FIFO' });
      await fixture.whenStable();
      const log = (fixture.nativeElement as HTMLElement).querySelector('[role="log"]')!.textContent!;
      expect(log).toContain('¿Qué es una cola?');
      expect(log).toContain('Una estructura FIFO');
    });

    it('renames and deletes with a confirmation', async () => {
      const fixture = await render('PRACTICANTE', chats);
      const root = await openList(fixture);
      root.querySelector<HTMLButtonElement>('[aria-label="Renombrar chat Primero"]')!.click();
      await fixture.whenStable();
      const input = root.querySelector<HTMLInputElement>('[data-rename-input]')!;
      input.value = 'Nuevo';
      input.form!.dispatchEvent(new Event('submit'));
      const patch = http.expectOne(`${url}/agent/conversations/a`);
      expect(patch.request.method).toBe('PATCH');
      patch.flush({ ...chats[0], title: 'Nuevo' });
      await fixture.whenStable();
      expect(texts(root, '[data-chat]')).toEqual(['Nuevo', 'Segundo']);

      root.querySelector<HTMLButtonElement>('[aria-label="Borrar chat Segundo"]')!.click();
      await fixture.whenStable();
      http.expectNone(`${url}/agent/conversations/b`);
      root.querySelector<HTMLButtonElement>('[data-confirm-delete]')!.click();
      http.expectOne(`${url}/agent/conversations/b`).flush(null, { status: 204, statusText: 'No Content' });
      await fixture.whenStable();
      expect(texts(root, '[data-chat]')).toEqual(['Nuevo']);
    });

    it('shows each error inline, with a retry only where it makes sense', async () => {
      const fixture = await render('PRACTICANTE');
      const root = fixture.nativeElement as HTMLElement;
      const store = TestBed.inject(AgentChatStore);
      store.send('hola');
      http.expectOne(`${url}/agent/chat`).flush({ message: 'Alcanzaste el límite de mensajes. Espera un minuto' },
        { status: 429, statusText: 'x' });
      await fixture.whenStable();
      expect(root.querySelector('[role="alert"]')!.textContent).toContain('Alcanzaste el límite de mensajes');
      expect(button(root, 'Reintentar envío')).toBeDefined();
      expect(root.querySelector('[data-generating]')).toBeNull();

      store.send('hola');
      http.expectOne(`${url}/agent/chat`).flush({ message: 'La cuenta no está activa' }, { status: 403, statusText: 'x' });
      await fixture.whenStable();
      expect(root.textContent).toContain('La cuenta no está activa');
      expect(root.textContent).not.toContain('Reintentar envío');
    });

    it('keeps the Hecho marks of a plan when the conversation is reopened', async () => {
      const fixture = await render('PRACTICANTE');
      const root = fixture.nativeElement as HTMLElement;
      const plan = { problems: [{ problemId: null, title: 'Calentamiento', topic: 'dp', difficulty: '800',
        reason: 'r', source: 'CODEFORCES', stage: 'WARMUP', url: 'https://codeforces.com/problemset/problem/1/A' }] };
      const store = TestBed.inject(AgentChatStore);
      store.send('plan');
      http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'practice', message: 'Plan', ...plan });
      await fixture.whenStable();
      root.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
      await fixture.whenStable();
      store.newChat();
      TestBed.inject(AgentConversations).open('c');
      http.expectOne(`${url}/agent/conversations/c`).flush({
        id: 'c', title: 't', createdAt: 'x', updatedAt: 'x',
        messages: [{ id: 2, role: 'ASSISTANT', content: 'Plan', createdAt: 'x',
          response: { conversationId: 'c', agent: 'practice', message: 'Plan', ...plan } }],
      });
      await fixture.whenStable();
      expect(root.querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
    });

    it('draws the group and action cards of a stored answer, with the action only when it is still pending', async () => {
      const { root } = await start('PRACTICANTE', {
        teams: [{ groupId: 1, name: 'Grupo guardado', expectedLevel: null, sessionSchedule: null, differences: [] }],
        action: { actionId: 'x', type: 'T', summary: 'Acción guardada', expiresAt: new Date(Date.now() - 1000).toISOString(), status: 'PENDING' },
      });
      expect(root.querySelector('[data-team-id="1"]')).not.toBeNull();
      expect(root.textContent).toContain('Acción guardada');
      expect(root.querySelector('.us19-action-card button')).toBeNull();
    });

    it('offers the Codeforces profile chip to practitioners', async () => {
      const fixture = await render('PRACTICANTE');
      expect(button(fixture.nativeElement as HTMLElement, 'Analiza mi perfil de Codeforces')).toBeDefined();
    });

    it('fills the topics from the selected coach team', async () => {
      const coach = await render('COACH');
      http.expectOne(`${url}/teams/me`).flush([{ groupId: 10, name: 'Grupo Demo', activeMembers: 1 }]);
      await coach.whenStable();
      http.expectOne(`${url}/analytics/teams/10/weaknesses`)
        .flush({ topics: [{ topicName: 'Grafos' }, { topicName: 'Geometría' }] });
      await coach.whenStable();
      const options = [...(coach.nativeElement as HTMLElement).querySelectorAll('select[name="topic"] option')]
        .map((option) => option.textContent!.trim());
      expect(options).toEqual(['Cualquier tema', 'Geometría', 'Grafos']);
    });
  });
});
