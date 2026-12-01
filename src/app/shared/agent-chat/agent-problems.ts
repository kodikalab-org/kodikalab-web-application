import { ChangeDetectionStrategy, Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import { AgentProblem } from '../../core/agent-api';
import { AgentDoneMarks } from './agent-done';
import { AgentChatStore } from '../../core/agent-chat-store';
import { RecommendationHandoff } from '../../core/recommendation-handoff';
import { CopyButton } from './copy-button';

const ASSIGN_PATH = '/coach/asignar-problema';
const STAGES: [AgentProblem['stage'], string][] = [
  ['WARMUP', 'Calentamiento'], ['LEVEL', 'Tu nivel'], ['CHALLENGE', 'Desafío'], [undefined, 'Otros problemas'],
];

/** `index` is the position in the answer, which identifies the card when its boxes are ticked. */
interface Card { problem: AgentProblem; index: number; url: string | null; }
interface Group { title: string; cards: Card[]; }

const rank = (card: Card) => {
  const difficulty = Number(card.problem.difficulty || NaN);
  return Number.isNaN(difficulty) ? Number.MAX_SAFE_INTEGER : difficulty;
};
const webUrl = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

/** A map keeps the topics in the order the server sent them. */
function byTopic(cards: Card[]): Group[] {
  const topics = new Map<string, Card[]>();
  for (const card of cards) topics.set(card.problem.topic, [...(topics.get(card.problem.topic) ?? []), card]);
  return [...topics].map(([title, list]) => ({ title, cards: list }));
}

/** Recommended problems: by topic, or by stage when they form a contest preparation plan. */
@Component({
  selector: 'app-agent-problems',
  imports: [CopyButton, MatButtonModule],
  host: { class: 'flex min-w-0 flex-col gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Global class names, shipped with this lazily loaded component to keep the initial bundle small.
  styleUrl: './agent-problems.css',
  encapsulation: ViewEncapsulation.None,
  template: `
    @if (!problems().length) {
      <p class="m-0 rounded-xl border border-dashed border-kl-border-strong p-3 text-kl-muted">
        No encontré problemas con esos criterios. Prueba con otro tema u otra dificultad.
      </p>
    }
    @for (group of groups(); track group.title) {
      <section data-group class="min-w-0" [attr.aria-label]="group.title">
        <h3 class="kl-artifact-group">{{ group.title }}</h3>
        @if (plan()) {
          <p class="m-0 text-xs text-kl-muted">{{ done(group) }} de {{ group.cards.length }} hechos</p>
        }
        <ul class="m-0 mt-2 grid list-none grid-cols-[repeat(auto-fill,minmax(min(220px,100%),1fr))] gap-2 p-0">
          @for (card of group.cards; track card.index) {
            <li class="kl-problem-card">
              @if (coach() && card.url) {
                <a class="font-bold text-kl-accent-link" [href]="card.url" target="_blank" rel="noopener noreferrer">
                  <span data-problem-title>{{ card.problem.title }}</span><span class="sr-only"> (se abre en otra pestaña)</span>
                </a>
              } @else {
                <strong class="text-kl-heading" data-problem-title>{{ card.problem.title }}</strong>
              }
              <p class="m-0 flex flex-wrap gap-1.5">
                @if (plan()) {
                  <span class="kl-chip">{{ card.problem.topic }}</span>
                }
                <span class="kl-chip kl-chip-strong">Dificultad {{ card.problem.difficulty ?? 'sin registrar' }}</span>
                <span class="kl-chip">{{ card.problem.source === 'CODEFORCES' ? 'Codeforces' : 'Catálogo' }}</span>
              </p>
              <p class="m-0 text-xs leading-relaxed">{{ card.problem.reason }}</p>
              @if (plan()) {
                <label class="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    class="size-4 accent-[var(--kl-accent)]"
                    [checked]="isChecked('done', card)"
                    (change)="check('done', card, $event)"
                  />
                  <span>Hecho<span class="sr-only">: {{ card.problem.title }}</span></span>
                </label>
              }
              @if (coach()) {
                <label class="flex cursor-pointer items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    class="size-4 accent-[var(--kl-accent)]"
                    [checked]="isChecked('pick', card)"
                    (change)="check('pick', card, $event)"
                  />
                  <span>Para asignar<span class="sr-only">: {{ card.problem.title }}</span></span>
                </label>
              } @else if (card.url) {
                <div class="mt-auto flex flex-wrap items-center gap-1 pt-1">
                  <a mat-stroked-button data-solve [href]="card.url" target="_blank" rel="noopener noreferrer">
                    Resolver<span class="sr-only"> {{ card.problem.title }} (se abre en otra pestaña)</span>
                  </a>
                  <app-copy-button label="Copiar enlace" [name]="'Copiar enlace de ' + card.problem.title" [text]="card.url" />
                </div>
              }
            </li>
          }
        </ul>
      </section>
    }
    @if (coach() && problems().length) {
      <button mat-flat-button type="button" class="self-start" [disabled]="!chosen().length" (click)="assign()">
        Asignar seleccionados ({{ chosen().length }})
      </button>
    }
  `,
})
export class AgentProblems {
  readonly problems = input.required<AgentProblem[]>();
  readonly messageId = input.required<number>();
  readonly coach = input.required<boolean>();

  private readonly store = inject(AgentChatStore);
  private readonly marks = inject(AgentDoneMarks);
  private readonly handoff = inject(RecommendationHandoff);
  private readonly router = inject(Router);

  private readonly cards = computed<Card[]>(() =>
    this.problems().map((problem, index) => ({ problem, index, url: webUrl(problem.url) })));
  protected readonly plan = computed(() => this.problems().some((problem) => problem.stage));

  protected readonly groups = computed<Group[]>(() => {
    const cards = this.cards();
    const groups = this.plan()
      ? STAGES.map(([stage, title]) => ({ title, cards: cards.filter((card) => card.problem.stage === stage) }))
        .filter((group) => group.cards.length)
      : byTopic(cards);
    return groups.map((group) => ({ ...group, cards: [...group.cards].sort((a, b) => rank(a) - rank(b)) }));
  });

  protected readonly chosen = computed(() =>
    this.groups().flatMap((group) => group.cards).filter((card) => this.isChecked('pick', card)));

  /** "Hecho" is saved with the conversation, so it survives reopening it; "Para asignar" is only for this screen. */
  protected isChecked(kind: 'done' | 'pick', card: Card): boolean {
    return kind === 'done'
      ? this.marks.isDone(card.problem)
      : this.store.isChecked(`${this.messageId()}:pick:${card.index}`);
  }

  protected check(kind: 'done' | 'pick', card: Card, event: Event): void {
    const value = (event.target as HTMLInputElement).checked;
    if (kind === 'done') this.marks.setDone(card.problem, value);
    else this.store.setChecked(`${this.messageId()}:pick:${card.index}`, value);
  }

  protected done(group: Group): number {
    return group.cards.filter((card) => this.isChecked('done', card)).length;
  }

  /** No team or competition travels with them: the coach chooses those on the assignment screen. */
  protected assign(): void {
    this.handoff.offer(this.chosen().map((card) => card.problem));
    void this.router.navigate([ASSIGN_PATH]).then((moved) => {
      if (moved !== false) this.store.panelOpen.set(false);
      // A refused move must not leave the choice waiting to appear much later.
      else if (!this.router.url.startsWith(ASSIGN_PATH)) this.handoff.clear();
    });
  }
}
