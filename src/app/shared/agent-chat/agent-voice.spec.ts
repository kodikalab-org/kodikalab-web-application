import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AgentChatStore } from '../../core/agent-chat-store';
import { API_URL } from '../../core/api';
import { Session } from '../../core/session';
import { AgentChat } from './agent-chat';
import { READ_ALOUD_KEY } from './agent-speech';
import { HOLD_HINT } from './agent-voice';

class FakeRecorder {
  static supported: (type: string) => boolean = (type) => type === 'audio/webm;codecs=opus';
  static isTypeSupported = (type: string) => FakeRecorder.supported(type);
  state = 'inactive';
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_stream: unknown, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? 'audio/webm';
  }
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['audio'], { type: this.mimeType }) });
    this.onstop?.();
  }
}

describe('Voice in the assistant chat', () => {
  let http: HttpTestingController;
  let url: string;
  let track: { stop: ReturnType<typeof vi.fn> };
  let getUserMedia: ReturnType<typeof vi.fn>;

  const useMicrophone = () => {
    track = { stop: vi.fn() };
    getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [track] });
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  };

  async function render(role: 'PRACTICANTE' | 'COACH' = 'PRACTICANTE') {
    TestBed.inject(Session).account.set({ token: 't', email: 'u@kodikalab.test', role, expiresAt: Date.now() + 60_000 });
    TestBed.tick();
    const fixture = TestBed.createComponent(AgentChat);
    http.expectOne((request) => request.url === `${url}/agent/conversations`).flush({
      content: [], page: 0, size: 20, totalElements: 0, totalPages: 1,
    });
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
    return fixture;
  }

  /** A new application, as after reloading the page. */
  const reload = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
  };

  const element = (fixture: { nativeElement: unknown }) => fixture.nativeElement as HTMLElement;
  const button = (fixture: { nativeElement: unknown }, mode: 'send' | 'dictate') =>
    element(fixture).querySelector<HTMLButtonElement>(`[data-voice="${mode}"]`)!;
  const pointer = (type: string, init: PointerEventInit = {}) =>
    new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, pointerType: 'mouse', ...init });
  const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

  /** Holds the button for `ms`, then lets go (at `release`, which may be far from the button). */
  async function hold(target: HTMLElement, ms: number, release: PointerEventInit = {}) {
    target.dispatchEvent(pointer('pointerdown'));
    await tick(ms);
    if (release.clientX) target.dispatchEvent(pointer('pointermove', release));
    target.dispatchEvent(pointer('pointerup', release));
    await tick();
  }

  const transcribe = () => http.expectOne(`${url}/agent/transcribe`);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    useMicrophone();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Session).logout();
    http = TestBed.inject(HttpTestingController);
    url = TestBed.inject(API_URL);
  });
  afterEach(() => {
    // Reading the saved conversation back after an answer is not what these tests are about.
    http.match((request) => request.url.startsWith(`${url}/agent/conversations/`));
    http.verify();
    TestBed.inject(Session).logout();
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });

  describe('recording', () => {
    it('hides both buttons without MediaRecorder or getUserMedia', async () => {
      vi.unstubAllGlobals();
      let fixture = await render();
      expect(button(fixture, 'send')).toBeNull();
      expect(button(fixture, 'dictate')).toBeNull();
      fixture.destroy();

      reload();
      useMicrophone();
      Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
      fixture = await render();
      expect(button(fixture, 'send')).toBeNull();
    });

    it('records while held and posts the audio as multipart, then sends the transcript as a voice message', async () => {
      const fixture = await render();
      await hold(button(fixture, 'send'), 800);

      const request = transcribe();
      const file = (request.request.body as FormData).get('audio') as File;
      expect(file.name).toBe('voz.webm');
      expect(file.type).toBe('audio/webm');
      expect(track.stop).toHaveBeenCalledTimes(1);
      request.flush({ transcript: '  ¿Qué practico hoy?  ', language: 'es', durationMs: 800 });

      const chat = http.expectOne(`${url}/agent/chat`);
      expect(chat.request.body).toEqual({ message: '¿Qué practico hoy?' });
      chat.flush({ conversationId: 'c', agent: 'insights', message: 'Practica grafos' });
      const store = TestBed.inject(AgentChatStore);
      expect(store.messages().map((m) => [m.author, m.text, m.viaVoice])).toEqual([
        ['user', '¿Qué practico hoy?', true], ['agent', 'Practica grafos', undefined],
      ]);
    });

    it('shows the recording state while held and the transcribing state afterwards', async () => {
      const fixture = await render();
      const target = button(fixture, 'send');
      target.dispatchEvent(pointer('pointerdown'));
      await tick(2200);
      fixture.detectChanges();
      const root = element(fixture);
      expect(target.getAttribute('aria-pressed')).toBe('true');
      expect(root.querySelector('[data-voice-clock]')!.textContent).toContain('0:02');
      expect(root.querySelector('[data-voice-action]')!.textContent).toContain('Suelta para enviar');
      expect(root.textContent).toContain('Desliza fuera para cancelar');
      expect(root.querySelector('[data-voice-live]')!.textContent).toContain('Grabando');
      expect(button(fixture, 'dictate').disabled).toBe(true);

      target.dispatchEvent(pointer('pointerup'));
      await tick();
      fixture.detectChanges();
      expect(root.querySelector('[data-voice-transcribing]')!.textContent).toContain('Transcribiendo');
      expect(root.querySelector('[data-voice-live]')!.textContent).toContain('Transcribiendo');
      expect(target.disabled).toBe(true);
      transcribe().flush({ transcript: 'hola', language: 'es', durationMs: null });
      http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'a', message: 'ok' });
    });

    it('uses the file extension of the container the browser records', async () => {
      FakeRecorder.supported = (type) => type === 'audio/mp4';
      try {
        const fixture = await render();
        await hold(button(fixture, 'dictate'), 500);
        const request = transcribe();
        expect(((request.request.body as FormData).get('audio') as File).name).toBe('voz.mp4');
        request.flush({ transcript: 'x', language: 'es', durationMs: null });
      } finally {
        FakeRecorder.supported = (type) => type === 'audio/webm;codecs=opus';
      }
    });

    it('cancels without any request when the pointer is released away from the button', async () => {
      const fixture = await render();
      const target = button(fixture, 'send');
      target.dispatchEvent(pointer('pointerdown'));
      await tick(1000);
      target.dispatchEvent(pointer('pointermove', { clientX: 400, clientY: 400 }));
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-voice-action]')!.textContent).toContain('Suelta para cancelar');
      target.dispatchEvent(pointer('pointerup', { clientX: 400, clientY: 400 }));
      await tick();
      fixture.detectChanges();

      http.expectNone(`${url}/agent/transcribe`);
      expect(track.stop).toHaveBeenCalledTimes(1);
      expect(element(fixture).querySelector('[data-voice-recording]')).toBeNull();
      expect(target.getAttribute('aria-pressed')).toBe('false');
    });

    it('cancels on pointercancel and on Escape, and lets the microphone go', async () => {
      const fixture = await render();
      const target = button(fixture, 'dictate');
      target.dispatchEvent(pointer('pointerdown'));
      await tick(600);
      target.dispatchEvent(pointer('pointercancel'));
      await tick();
      expect(track.stop).toHaveBeenCalledTimes(1);

      target.dispatchEvent(pointer('pointerdown'));
      await tick(600);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await tick();
      target.dispatchEvent(pointer('pointerup'));
      await tick();
      expect(track.stop).toHaveBeenCalledTimes(2);
      http.expectNone(`${url}/agent/transcribe`);
    });

    it('ignores a tap shorter than 300 ms and shows the hint', async () => {
      const fixture = await render();
      await hold(button(fixture, 'send'), 100);
      fixture.detectChanges();

      http.expectNone(`${url}/agent/transcribe`);
      expect(track.stop).toHaveBeenCalledTimes(1);
      expect(element(fixture).querySelector('[data-voice-hint]')!.textContent).toContain(HOLD_HINT);
      await tick(3500);
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-voice-hint]')).toBeNull();
    });

    it('finishes by itself after 60 seconds', async () => {
      const fixture = await render();
      button(fixture, 'send').dispatchEvent(pointer('pointerdown'));
      await tick(59_000);
      http.expectNone(`${url}/agent/transcribe`);
      await tick(1000);
      const request = transcribe();
      expect(track.stop).toHaveBeenCalledTimes(1);
      request.flush({ transcript: 'largo', language: 'es', durationMs: 60000 });
      http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'a', message: 'ok' });
    });

    it('records with the keyboard: hold Space or Enter, release to finish', async () => {
      const fixture = await render();
      const target = button(fixture, 'dictate');
      target.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      target.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, repeat: true }));
      await tick(700);
      expect(getUserMedia).toHaveBeenCalledTimes(1);
      target.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
      await tick();
      transcribe().flush({ transcript: 'hola', language: 'es', durationMs: null });
    });

    it('releases the microphone when the view is destroyed while recording', async () => {
      const fixture = await render();
      button(fixture, 'send').dispatchEvent(pointer('pointerdown'));
      await tick(500);
      fixture.destroy();
      expect(track.stop).toHaveBeenCalledTimes(1);
      http.expectNone(`${url}/agent/transcribe`);
    });

    it('releases a microphone that arrives after the person already let go far away', async () => {
      let grant!: (stream: unknown) => void;
      getUserMedia.mockReturnValue(new Promise((resolve) => (grant = resolve)));
      const fixture = await render();
      const target = button(fixture, 'send');
      target.dispatchEvent(pointer('pointerdown'));
      target.dispatchEvent(pointer('pointercancel'));
      grant({ getTracks: () => [track] });
      await tick();
      expect(track.stop).toHaveBeenCalledTimes(1);
      http.expectNone(`${url}/agent/transcribe`);
    });
  });

  describe('modes', () => {
    it('dictation puts the transcript at the cursor of the box and sends nothing', async () => {
      const fixture = await render();
      const box = element(fixture).querySelector<HTMLTextAreaElement>('textarea')!;
      TestBed.inject(AgentChatStore).draft.set('hola mundo');
      fixture.detectChanges();
      box.dispatchEvent(new Event('focus'));
      box.setSelectionRange(4, 4);

      await hold(button(fixture, 'dictate'), 700);
      transcribe().flush({ transcript: 'querido', language: 'es', durationMs: null });
      fixture.detectChanges();

      http.expectNone(`${url}/agent/chat`);
      expect(TestBed.inject(AgentChatStore).draft()).toBe('hola querido mundo');
      expect(box.value).toBe('hola querido mundo');
      expect(box.selectionStart).toBe('hola querido'.length);
      expect(TestBed.inject(AgentChatStore).messages()).toEqual([]);
    });

    it('dictation appends with a space when the box was never used, and into an empty box as is', async () => {
      const fixture = await render();
      const store = TestBed.inject(AgentChatStore);
      await hold(button(fixture, 'dictate'), 700);
      transcribe().flush({ transcript: 'primero', language: 'es', durationMs: null });
      expect(store.draft()).toBe('primero');
      await hold(button(fixture, 'dictate'), 700);
      transcribe().flush({ transcript: 'segundo', language: 'es', durationMs: null });
      expect(store.draft()).toBe('primero segundo');
    });

    it('disables both buttons while a message is sending', async () => {
      const fixture = await render();
      TestBed.inject(AgentChatStore).send('hola');
      fixture.detectChanges();
      expect(button(fixture, 'send').disabled).toBe(true);
      expect(button(fixture, 'dictate').disabled).toBe(true);
      http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'a', message: 'ok' });
    });
  });

  describe('errors', () => {
    it('asks for permission when the microphone is denied', async () => {
      getUserMedia.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
      const fixture = await render();
      await hold(button(fixture, 'send'), 200);
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-voice-error]')!.textContent)
        .toContain('Permite el acceso al micrófono para hablarle al asistente');
      expect(element(fixture).querySelector('[data-voice-error]')!.getAttribute('role')).toBe('alert');
    });

    it('says so when there is no microphone', async () => {
      getUserMedia.mockRejectedValue(new DOMException('none', 'NotFoundError'));
      const fixture = await render();
      await hold(button(fixture, 'dictate'), 200);
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-voice-error]')!.textContent).toContain('No encontramos un micrófono');
    });

    it.each([
      [400, 'No se entendió el audio.'],
      [429, 'Demasiadas solicitudes de voz.'],
      [503, 'La transcripción por voz no está disponible en este momento.'],
    ])('shows the %s message of the server inline and keeps the draft', async (status, message) => {
      const fixture = await render();
      TestBed.inject(AgentChatStore).draft.set('mi borrador');
      await hold(button(fixture, 'send'), 700);
      transcribe().flush({ message }, { status, statusText: 'Error' });
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-voice-error]')!.textContent).toContain(message);
      expect(TestBed.inject(AgentChatStore).draft()).toBe('mi borrador');
      expect(track.stop).toHaveBeenCalledTimes(1);
      http.expectNone(`${url}/agent/chat`);
    });

    it('treats an empty transcript as an error instead of sending it', async () => {
      const fixture = await render();
      await hold(button(fixture, 'send'), 700);
      transcribe().flush({ transcript: '   ', language: 'es', durationMs: null });
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-voice-error]')!.textContent).toContain('No pudimos entender el audio');
      http.expectNone(`${url}/agent/chat`);
    });
  });

  describe('spoken replies', () => {
    let speak: ReturnType<typeof vi.fn>;
    let cancel: ReturnType<typeof vi.fn>;

    const useSpeech = () => {
      speak = vi.fn();
      cancel = vi.fn();
      vi.stubGlobal('speechSynthesis', {
        speak, cancel, getVoices: () => [{ lang: 'en-US' }, { lang: 'es-ES' }, { lang: 'es-419' }],
      });
      vi.stubGlobal('SpeechSynthesisUtterance', class {
        voice: unknown = null; lang = ''; onend: (() => void) | null = null; onerror: (() => void) | null = null;
        constructor(public text: string) { /* holds what is read */ }
      });
    };
    const spoken = () => speak.mock.calls.map(([utterance]) => (utterance as { text: string }).text);
    const reply = (message: string) => {
      http.expectOne(`${url}/agent/chat`).flush({ conversationId: 'c', agent: 'a', message });
    };

    beforeEach(() => {
      useMicrophone();
      useSpeech();
    });

    it('reads the answer to a voice message with a Spanish voice, without Markdown, code or links', async () => {
      const fixture = await render();
      TestBed.inject(AgentChatStore).send('hola', true);
      reply('Usa **BFS**: [guía](https://cp-algorithms.com)\n```cpp\nint x;\n```\nSuerte');
      fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();

      expect(spoken()).toEqual(['Usa BFS: guía Suerte']);
      const utterance = speak.mock.calls[0][0] as { lang: string };
      expect(utterance.lang).toBe('es-419');
    });

    it('does not read the answer to a typed message', async () => {
      const fixture = await render();
      TestBed.inject(AgentChatStore).send('hola');
      reply('Respuesta');
      fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
      expect(speak).not.toHaveBeenCalled();
    });

    it('does not read anything with the toggle off, and the choice is persisted', async () => {
      let fixture = await render();
      const toggle = () => element(fixture).querySelector<HTMLButtonElement>('[data-read-toggle]')!;
      expect(toggle().getAttribute('aria-pressed')).toBe('true');
      toggle().click();
      fixture.detectChanges();
      expect(toggle().getAttribute('aria-pressed')).toBe('false');
      expect(localStorage.getItem(READ_ALOUD_KEY)).toBe('off');

      TestBed.inject(AgentChatStore).send('hola', true);
      reply('Respuesta');
      fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
      expect(speak).not.toHaveBeenCalled();

      fixture.destroy();
      reload();
      fixture = await render();
      expect(toggle().getAttribute('aria-pressed')).toBe('false');
    });

    it('lets the person stop the reading, and stops it when a new recording starts or the view goes away', async () => {
      const fixture = await render();
      TestBed.inject(AgentChatStore).send('hola', true);
      reply('Una respuesta larga');
      fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    fixture.detectChanges();
      fixture.detectChanges();

      const stop = element(fixture).querySelector<HTMLButtonElement>('[data-stop-reading]')!;
      expect(stop.textContent).toContain('Detener lectura');
      cancel.mockClear();
      stop.click();
      fixture.detectChanges();
      expect(cancel).toHaveBeenCalled();
      expect(element(fixture).querySelector('[data-stop-reading]')).toBeNull();

      cancel.mockClear();
      button(fixture, 'send').dispatchEvent(pointer('pointerdown'));
      await tick(400);
      expect(cancel).toHaveBeenCalled();
      button(fixture, 'send').dispatchEvent(pointer('pointercancel'));

      cancel.mockClear();
      fixture.destroy();
      expect(cancel).toHaveBeenCalled();
    });

    it('hides the toggle when the browser cannot speak', async () => {
      vi.unstubAllGlobals();
      useMicrophone();
      const fixture = await render();
      expect(element(fixture).querySelector('[data-read-toggle]')).toBeNull();
      expect(button(fixture, 'send')).not.toBeNull();
    });
  });
});
