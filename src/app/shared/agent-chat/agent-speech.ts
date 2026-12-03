import { Injectable, signal } from '@angular/core';
import { readStorage, writeStorage } from '../../core/agent-chat-store';

export const READ_ALOUD_KEY = 'kodikalab.agent-read-aloud';
/** Long answers are cut: browsers stop reading a very long utterance halfway. */
const MAX_SPOKEN_CHARS = 2000;
/** The Spanish variants that suit this audience best, in order. */
const VOICE_ORDER = ['es-419', 'es-pe', 'es-es'];

/** What a person would say out loud: no Markdown marks, no code and no addresses. */
export function speakableText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    // The line that cites where an answer comes from is for the eyes.
    .replace(/^[ \t>*_]*Fuente[*_]*:.*$/gm, ' ')
    .replace(/[«»]/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+|www\.\S+/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, '')
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, ' ')
    .replace(/\|/g, ', ')
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SPOKEN_CHARS);
}

/** Prefers a Spanish voice, in the order of `VOICE_ORDER`; `null` leaves the choice to the browser. */
export function pickVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const spanish = voices.filter((voice) => voice.lang?.toLowerCase().startsWith('es'));
  for (const lang of VOICE_ORDER) {
    const match = spanish.find((voice) => voice.lang.toLowerCase().replace('_', '-') === lang);
    if (match) return match;
  }
  return spanish[0] ?? null;
}

/** Reads answers out loud with the browser voices. Nothing is sent anywhere. */
@Injectable({ providedIn: 'root' })
export class AgentSpeech {
  /** The toggle of the chat: on unless the person turned it off. */
  readonly enabled = signal(readStorage(READ_ALOUD_KEY) !== 'off');
  readonly speaking = signal(false);
  private current: SpeechSynthesisUtterance | null = null;

  supported(): boolean {
    return typeof globalThis.speechSynthesis?.speak === 'function' && typeof globalThis.SpeechSynthesisUtterance === 'function';
  }

  setEnabled(on: boolean): void {
    this.enabled.set(on);
    writeStorage(READ_ALOUD_KEY, on ? null : 'off');
    if (!on) this.stop();
  }

  /** Reads `markdown` when the toggle is on. A reading in progress is replaced. */
  speak(markdown: string): void {
    if (!this.supported() || !this.enabled()) return;
    const text = speakableText(markdown);
    if (!text) return;
    this.stop();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(globalThis.speechSynthesis.getVoices?.() ?? []);
    if (voice) utterance.voice = voice;
    utterance.lang = voice?.lang ?? 'es-419';
    const done = () => {
      if (this.current !== utterance) return;
      this.current = null;
      this.speaking.set(false);
    };
    utterance.onend = done;
    utterance.onerror = done;
    this.current = utterance;
    this.speaking.set(true);
    globalThis.speechSynthesis.speak(utterance);
  }

  stop(): void {
    this.current = null;
    this.speaking.set(false);
    if (this.supported()) globalThis.speechSynthesis.cancel();
  }
}
