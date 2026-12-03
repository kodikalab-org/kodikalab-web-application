import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { AgentApi, transcribeError } from '../../core/agent-api';
import { AgentSpeech } from './agent-speech';
import {
  MAX_RECORDING_MS, MIN_RECORDING_MS, VoiceRecorder, extensionFor, microphoneError, voiceSupported,
} from './voice-recorder';

/** `send` posts the transcript as a message; `dictate` only writes it in the message box. */
export type VoiceMode = 'send' | 'dictate';
type Phase = 'idle' | 'starting' | 'recording' | 'transcribing';

export const HOLD_HINT = 'Mantén presionado para grabar';
export const UNINTELLIGIBLE_MESSAGE = 'No pudimos entender el audio. Habla más cerca del micrófono e inténtalo de nuevo.';

/**
 * Hold-to-record for the composer. One recording at a time, shared by the two buttons. The microphone is released
 * whichever way the recording ends, including when the view goes away.
 */
@Injectable()
export class AgentVoice {
  private readonly api = inject(AgentApi);
  private readonly speech = inject(AgentSpeech);

  readonly supported = voiceSupported();
  readonly mode = signal<VoiceMode | null>(null);
  readonly phase = signal<Phase>('idle');
  readonly seconds = signal(0);
  /** 0 to 1; stays at 0 when the person asked for less motion. */
  readonly level = signal(0);
  /** The pointer is held away from the button: letting go cancels. */
  readonly outside = signal(false);
  readonly hint = signal<string | null>(null);
  readonly error = signal<string | null>(null);

  readonly active = computed(() => this.phase() !== 'idle');
  /** What a screen reader says; errors have their own alert. */
  readonly announcement = computed(() => {
    switch (this.phase()) {
      case 'recording': return 'Grabando';
      case 'transcribing': return 'Transcribiendo';
      default: return this.hint() ?? '';
    }
  });

  /** Receives the text of a finished recording. */
  handler: (mode: VoiceMode, text: string) => void = () => undefined;

  private recorder: VoiceRecorder | null = null;
  /** Bumped by every press, so what a previous one left behind is ignored. */
  private turn = 0;
  private released = false;
  private limit?: ReturnType<typeof setTimeout>;
  private tick?: ReturnType<typeof setInterval>;
  private frame?: number;
  private hintTimer?: ReturnType<typeof setTimeout>;
  private request?: Subscription;
  private readonly reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  private readonly escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.phase() !== 'idle') this.cancel();
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.cancel();
      this.request?.unsubscribe();
      clearTimeout(this.hintTimer);
    });
  }

  /** The button went down (pointer or key). */
  async press(mode: VoiceMode): Promise<void> {
    if (!this.supported || this.phase() !== 'idle') return;
    this.speech.stop();
    const turn = ++this.turn;
    this.released = false;
    this.mode.set(mode);
    this.error.set(null);
    this.setHint(null);
    this.outside.set(false);
    this.phase.set('starting');
    let recorder: VoiceRecorder;
    try {
      recorder = await VoiceRecorder.open();
    } catch (error) {
      if (turn === this.turn) {
        this.phase.set('idle');
        this.error.set(microphoneError(error));
      }
      return;
    }
    if (turn !== this.turn) {
      // Cancelled while the browser was asking for the microphone.
      recorder.discard();
      return;
    }
    try {
      recorder.start();
    } catch (error) {
      recorder.discard();
      this.phase.set('idle');
      this.error.set(microphoneError(error));
      return;
    }
    this.recorder = recorder;
    this.seconds.set(0);
    this.phase.set('recording');
    const startedAt = Date.now();
    this.tick = setInterval(() => this.seconds.set(Math.floor((Date.now() - startedAt) / 1000)), 250);
    this.limit = setTimeout(() => void this.finish(), MAX_RECORDING_MS);
    document.addEventListener('keydown', this.escape);
    if (!this.reduced && typeof requestAnimationFrame === 'function') this.measure();
    if (this.released) await this.finish();
  }

  /** The button came up: sends the recording, unless the pointer was away from it. */
  async release(): Promise<void> {
    if (this.phase() === 'starting') {
      this.released = true;
      return;
    }
    if (this.outside()) this.cancel();
    else await this.finish();
  }

  /** Throws the recording away. */
  cancel(): void {
    this.turn++;
    this.stopTimers();
    this.recorder?.discard();
    this.recorder = null;
    this.outside.set(false);
    if (this.phase() !== 'transcribing') this.phase.set('idle');
  }

  /** Ends the recording and turns it into text. */
  async finish(): Promise<void> {
    const recorder = this.recorder;
    if (!recorder || this.phase() !== 'recording') return;
    const mode = this.mode();
    const turn = this.turn;
    this.recorder = null;
    this.stopTimers();
    this.phase.set('transcribing');
    let recording;
    try {
      recording = await recorder.stop();
    } catch (error) {
      this.fail(turn, microphoneError(error));
      return;
    }
    if (turn !== this.turn) return;
    if (recording.durationMs < MIN_RECORDING_MS) {
      this.phase.set('idle');
      this.setHint(HOLD_HINT);
      return;
    }
    this.request = this.api.transcribe(recording.blob, `voz.${extensionFor(recording.mimeType)}`).subscribe({
      next: ({ transcript }) => {
        if (turn !== this.turn) return;
        this.phase.set('idle');
        const text = transcript?.trim();
        if (!text) this.error.set(UNINTELLIGIBLE_MESSAGE);
        else if (mode) this.handler(mode, text);
      },
      error: (error: unknown) => this.fail(turn, transcribeError(error)),
    });
  }

  /** The pointer left or came back to the button. */
  setOutside(value: boolean): void {
    if (this.phase() === 'recording') this.outside.set(value);
  }

  /** A tap that did not reach the minimum, or any short-lived notice. */
  private setHint(text: string | null): void {
    clearTimeout(this.hintTimer);
    this.hint.set(text);
    if (text) this.hintTimer = setTimeout(() => this.hint.set(null), 3000);
  }

  private fail(turn: number, message: string): void {
    if (turn !== this.turn) return;
    this.phase.set('idle');
    this.error.set(message);
  }

  private measure(): void {
    const step = () => {
      this.level.set(this.recorder?.level() ?? 0);
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  private stopTimers(): void {
    clearTimeout(this.limit);
    clearInterval(this.tick);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.level.set(0);
    document.removeEventListener('keydown', this.escape);
  }
}
