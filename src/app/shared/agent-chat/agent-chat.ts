import { Icon } from '../icon/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { NavigationStart, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { AGENT_MESSAGE_LIMIT } from '../../core/agent-api';
import { Artifact, artifactsOf } from '../../core/agent-artifacts';
import { AgentChatMessage, AgentChatStore } from '../../core/agent-chat-store';
import { AgentNavigator } from '../../core/agent-navigation';
import { Session } from '../../core/session';
import { CoachGroup, TeamsApi } from '../../core/teams-api';
import { AgentAnswer } from './agent-answer';
import { AgentArtifactCard } from './agent-artifact-card';
import { AgentArtifactPanel } from './agent-artifact-panel';
import { AgentChartView } from './agent-chart';
import { AgentConversations } from './agent-conversations';
import { AgentActionCard } from './agent-action-card';
import { readableResult } from './agent-action-text';
import { AgentChoiceList } from './agent-choices';
import { AgentTeamCards } from './agent-team-cards';
import { AgentHistory } from './agent-history';
import { AgentProblems } from './agent-problems';
import { AgentCriteria, AgentSuggestions } from './agent-suggestions';
import { CopyButton } from './copy-button';
import { AgentSpeech } from './agent-speech';
import { AgentVoice, VoiceMode } from './agent-voice';
import { VoiceIcon } from './agent-voice-icon';

/** Conversation with the assistant. It only draws what the server sends: no figure is computed here. */
@Component({
  selector: 'app-agent-chat',
  imports: [Icon, MatTooltipModule, 
    AgentActionCard, AgentChoiceList, AgentAnswer, AgentArtifactCard, AgentArtifactPanel, AgentChartView, AgentHistory, AgentCriteria, AgentProblems, AgentSuggestions, AgentTeamCards, CopyButton, VoiceIcon,
    MatButtonModule, MatFormFieldModule, MatSelectModule,
  ],
  templateUrl: './agent-chat.html',
  styleUrl: './agent-chat.css',
  providers: [AgentVoice],
  // The team box is rounded and translucent instead of Material's flat opaque fill.
  host: {
    class:
      'flex min-h-0 flex-1 flex-col [--mat-form-field-outlined-container-shape:16px] ' +
      '[--mat-form-field-outlined-outline-color:var(--kl-border-strong)] ' +
      '[--mat-form-field-outlined-focus-outline-color:var(--kl-accent-text)]',
  },
})
export class AgentChat {
  protected readonly store = inject(AgentChatStore);
  protected readonly session = inject(Session);
  private readonly conversations = inject(AgentConversations);
  private readonly teams = inject(TeamsApi);
  private readonly navigator = inject(AgentNavigator);
  protected readonly voice = inject(AgentVoice);
  protected readonly speech = inject(AgentSpeech);
  private readonly history = viewChild<ElementRef<HTMLElement>>('history');
  protected readonly limit = AGENT_MESSAGE_LIMIT;
  /** The full assistant page; the floating panel keeps the compact layout. */
  readonly page = input(false);
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  /** Suggestions and criteria, opened with the "+" button. */
  protected readonly extras = signal(false);
  /** Saved chats shown on demand: always on phones, and on the welcome screen. */
  protected readonly chatsOpen = signal(false);
  protected readonly started = computed(() => this.store.messages().length > 0);
  /** The user message that is still waiting for its answer. */
  protected readonly waitingId = computed(() => {
    const last = this.store.messages().at(-1);
    return this.store.sending() && last?.author === 'user' ? last.id : null;
  });

  /** Only the choices of the last answer can still be picked. */
  protected readonly lastAnswerId = computed(() =>
    this.store.messages().slice().reverse().find((message) => message.author === 'agent')?.id ?? null);

  /** What the user said right after each answer, which is how a picked choice is recognised, also when reopened. */
  protected readonly replies = computed(() => {
    const list = this.store.messages();
    return new Map(list.map((message, index) => [message.id, list[index + 1]?.author === 'user' ? list[index + 1].text : null]));
  });

  protected text(message: AgentChatMessage): string {
    return message.operationResult || message.response?.agent === 'actions' ? readableResult(message.text) : message.text;
  }

  protected choose(message: string): void {
    // The picked button is about to be disabled for good; the focus stays in the conversation.
    if (this.store.send(message)) this.history()?.nativeElement.focus({ preventScroll: true });
  }

  private readonly panel = viewChild(AgentArtifactPanel);
  private readonly openKey = signal<string | null>(null);
  /** Where the focus goes back when the panel closes. */
  private opener: HTMLElement | null = null;
  private focusPanel = false;

  /** Artifacts by answer; only the full page has room to show them beside the conversation. */
  protected readonly artifacts = computed(() =>
    new Map(this.store.messages().map((message) => [message.id, this.page() ? artifactsOf(message) : []])));

  /** `null` as soon as its answer leaves the screen, for example when another chat is opened. */
  protected readonly opened = computed(() => {
    const key = this.openKey();
    if (!key) return null;
    for (const message of this.store.messages()) {
      const artifacts = this.artifacts().get(message.id) ?? [];
      const current = artifacts.find((artifact) => artifact.key === key);
      if (current) return { message, artifacts, current };
    }
    return null;
  });

  protected card(messageId: number, kind: Artifact['kind']): Artifact | undefined {
    return this.artifacts().get(messageId)?.find((artifact) => artifact.kind === kind);
  }

  protected show(key: string, opener: EventTarget | null): void {
    this.opener = opener as HTMLElement | null;
    this.focusPanel = true;
    this.openKey.set(key);
  }

  protected showCode(messageId: number, codeIndex: number): void {
    this.show(`${messageId}:code:${codeIndex}`, document.activeElement);
  }

  protected select(key: string): void {
    this.openKey.set(key);
  }

  protected closePanel(): void {
    this.openKey.set(null);
    if (this.opener?.isConnected) this.opener.focus();
    this.opener = null;
  }

  protected readonly coach = computed(() => (this.session.demo() ?? this.session.account()?.role) === 'COACH');
  protected readonly coachTeams = computed(() =>
    this.coach() ? this.teams.mine().filter((team): team is CoachGroup => !('membership' in team)) : []);

  /** The message box has had the cursor in it, so its selection means something. */
  protected boxUsed = false;
  private keyHeld = false;

  protected readonly clock = computed(() => {
    const seconds = this.voice.seconds();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  protected voiceDisabled(mode: VoiceMode): boolean {
    return this.store.sending() || this.store.opening() || this.voice.phase() === 'transcribing'
      || (this.voice.active() && this.voice.mode() !== mode);
  }

  protected voiceClass(mode: VoiceMode): string {
    const recording = this.voice.phase() === 'recording' && this.voice.mode() === mode;
    return 'kl-agent-tool touch-none select-none [-webkit-touch-callout:none] [-webkit-user-select:none] '
      + 'disabled:cursor-not-allowed disabled:opacity-50 '
      + (recording ? (this.voice.outside() ? 'bg-kl-danger/30!' : 'bg-kl-danger/70! text-white') : '');
  }

  protected pressVoice(mode: VoiceMode, event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      // Without capture the pointer still works while it stays over the button.
    }
    void this.voice.press(mode);
  }

  /** Sliding away from the button arms the cancel; coming back disarms it. */
  protected moveVoice(event: PointerEvent): void {
    if (!this.voice.active()) return;
    const slack = 12;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.voice.setOutside(event.clientX < rect.left - slack || event.clientX > rect.right + slack
      || event.clientY < rect.top - slack || event.clientY > rect.bottom + slack);
  }

  protected releaseVoice(): void {
    void this.voice.release();
  }

  protected keyDownVoice(mode: VoiceMode, event: KeyboardEvent): void {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (event.repeat || this.keyHeld) return;
    this.keyHeld = true;
    void this.voice.press(mode);
  }

  protected keyUpVoice(event: KeyboardEvent): void {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (!this.keyHeld) return;
    this.keyHeld = false;
    void this.voice.release();
  }

  protected blurVoice(): void {
    if (!this.keyHeld) return;
    this.keyHeld = false;
    this.voice.cancel();
  }

  protected readonly skills = ['Resuelve dudas', 'Explica soluciones', 'Te guía en tu práctica'];

  protected readonly teamsFailed = signal(false);
  /** Answer whose destination could not be opened. */
  protected readonly blockedAnswer = signal<number | null>(null);

  /** The assistant still works without the list: the coach can name the team in the message. */
  protected loadTeams(): void {
    this.teamsFailed.set(false);
    this.teams.loadMine().subscribe({
      next: () => {
        const options = this.coachTeams();
        if (this.store.teamId() === null && options.length) {
          this.store.teamId.set((options.find((team) => team.activeMembers > 0) ?? options[0]).groupId);
        }
      },
      error: () => this.teamsFailed.set(true),
    });
  }

  constructor() {
    this.voice.handler = (mode, text) => (mode === 'send' ? this.sendSpoken(text) : this.dictate(text));
    // Nothing keeps being read once the view or the page it was read for is gone.
    inject(Router).events.pipe(filter((event) => event instanceof NavigationStart), takeUntilDestroyed())
      .subscribe(() => this.speech.stop());
    inject(DestroyRef).onDestroy(() => this.speech.stop());
    // The answer to a message sent by voice is read when it arrives; reopening a chat reads nothing.
    let read = this.store.arrived();
    effect(() => {
      const arrived = this.store.arrived();
      if (arrived === null || arrived === read) return;
      read = arrived;
      untracked(() => {
        const list = this.store.messages();
        const index = list.findIndex((message) => message.id === arrived);
        const asked = list.slice(0, Math.max(index, 0)).reverse().find((message) => message.author === 'user');
        if (index >= 0 && asked?.viaVoice) this.speech.speak(list[index].text);
      });
    });
    if (this.coach() && !this.session.demo()) this.loadTeams();
    this.conversations.ensure();
    // Opening or starting a chat leaves the list of chats out of the way.
    effect(() => {
      this.store.activeChatId();
      untracked(() => this.chatsOpen.set(false));
    });
    afterRenderEffect(() => {
      const panel = this.panel();
      if (panel && this.focusPanel) {
        this.focusPanel = false;
        panel.focus();
      }
    });
    // A new answer opens its first artifact when there is room beside the conversation; the focus stays put.
    // What had already arrived before this view existed is not opened again.
    let seen = this.store.arrived();
    effect(() => {
      const arrived = this.store.arrived();
      if (arrived === null || arrived === seen) return;
      seen = arrived;
      untracked(() => {
        const answer = this.store.messages().find((message) => message.id === arrived);
        if (!answer || !this.page() || !globalThis.matchMedia?.('(min-width: 1280px)').matches) return;
        const first = artifactsOf(answer)[0];
        if (first) this.openKey.set(first.key);
      });
    });
    afterRenderEffect(() => {
      const last = this.store.messages().at(-1);
      this.store.sending();
      const element = this.history()?.nativeElement;
      if (!element) return;
      // The welcome is read from the top.
      if (!last) {
        element.scrollTop = 0;
        return;
      }
      // A long answer is read from its beginning; anything else keeps the latest line in view.
      const answer = last?.author === 'agent' && !this.store.sending()
        ? element.querySelector<HTMLElement>('[data-message="' + last.id + '"]') : null;
      element.scrollTop = answer
        ? element.scrollTop + answer.getBoundingClientRect().top - element.getBoundingClientRect().top - 12
        : element.scrollHeight;
    });
    // `field-sizing: content` grows the box on its own; browsers without it get the height set here.
    afterRenderEffect(() => {
      this.store.draft();
      const box = this.box()?.nativeElement;
      if (!box || globalThis.CSS?.supports?.('field-sizing', 'content') !== false) return;
      box.style.height = 'auto';
      box.style.height = `${box.scrollHeight}px`;
    });
  }

  protected open(answerId: number, destination: string): void {
    this.blockedAnswer.set(this.navigator.go(destination) ? null : answerId);
  }

  protected prepare(text: string): void {
    // What the user already wrote is never replaced.
    const draft = this.store.draft();
    this.write(draft.trim() ? `${draft.trimEnd()}\n${text}` : text);
  }

  protected insertCode(): void {
    const draft = this.store.draft().trimEnd();
    this.write(`${draft}${draft ? '\n' : ''}\`\`\`\n\n\`\`\``, 4);
  }

  /** Puts the text in the box and leaves the cursor `fromEnd` characters before its end. */
  private write(text: string, fromEnd = 0): void {
    const next = text.slice(0, AGENT_MESSAGE_LIMIT);
    this.store.draft.set(next);
    const box = this.box()?.nativeElement;
    if (!box) return;
    box.value = next;
    box.focus();
    box.setSelectionRange(next.length - fromEnd, next.length - fromEnd);
  }

  /** The transcript goes out exactly like a typed message; if it cannot, it is kept in the box. */
  private sendSpoken(text: string): void {
    if (!this.store.send(text, true) && !this.store.sending()) this.insert(text);
  }

  private dictate(text: string): void {
    this.insert(text);
  }

  /** Puts `text` at the cursor (or at the end when the box was never used), with spaces around it, and focuses the box. */
  private insert(text: string): void {
    const draft = this.store.draft();
    const box = this.box()?.nativeElement;
    const start = this.boxUsed && box ? Math.min(box.selectionStart ?? draft.length, draft.length) : draft.length;
    const end = this.boxUsed && box ? Math.min(Math.max(box.selectionEnd ?? start, start), draft.length) : draft.length;
    const before = draft.slice(0, start);
    const after = draft.slice(end);
    const lead = before && !/\s$/.test(before) ? ' ' : '';
    const trail = after && !/^\s/.test(after) ? ' ' : '';
    const next = `${before}${lead}${text}${trail}${after}`.slice(0, AGENT_MESSAGE_LIMIT);
    const cursor = Math.min(before.length + lead.length + text.length, next.length);
    this.store.draft.set(next);
    if (!box) return;
    box.value = next;
    box.focus();
    box.setSelectionRange(cursor, cursor);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.store.send(this.store.draft());
  }

  /** Enter sends; Shift+Enter writes a new line. */
  protected onEnter(event: Event): void {
    const key = event as KeyboardEvent;
    if (!key.shiftKey && !key.isComposing) this.submit(event);
  }
}
