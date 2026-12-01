import { Icon } from '../icon/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  Component, ElementRef, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { AGENT_MESSAGE_LIMIT } from '../../core/agent-api';
import { Artifact, artifactsOf } from '../../core/agent-artifacts';
import { AgentChatStore } from '../../core/agent-chat-store';
import { AgentNavigator } from '../../core/agent-navigation';
import { Session } from '../../core/session';
import { CoachGroup, TeamsApi } from '../../core/teams-api';
import { AgentAnswer } from './agent-answer';
import { AgentArtifactCard } from './agent-artifact-card';
import { AgentArtifactPanel } from './agent-artifact-panel';
import { AgentChartView } from './agent-chart';
import { AgentConversations } from './agent-conversations';
import { AgentActionCard } from './agent-action-card';
import { AgentTeamCards } from './agent-team-cards';
import { AgentHistory } from './agent-history';
import { AgentProblems } from './agent-problems';
import { AgentCriteria, AgentSuggestions } from './agent-suggestions';
import { CopyButton } from './copy-button';

/** Conversation with the assistant. It only draws what the server sends: no figure is computed here. */
@Component({
  selector: 'app-agent-chat',
  imports: [Icon, MatTooltipModule, 
    AgentActionCard, AgentAnswer, AgentArtifactCard, AgentArtifactPanel, AgentChartView, AgentHistory, AgentCriteria, AgentProblems, AgentSuggestions, AgentTeamCards, CopyButton,
    MatButtonModule, MatFormFieldModule, MatSelectModule,
  ],
  templateUrl: './agent-chat.html',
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
