import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { AgentChatStore } from '../../core/agent-chat-store';
import { TeamApi } from '../../core/team-api';

interface Suggestion {
  label: string;
  icon: 'book' | 'code' | 'target' | 'trend';
  /** Sent as it is, so each one is a complete request. */
  send?: string;
  /** Written in the message box for the user to finish. */
  prefill?: string;
}

const HOW_TO: Suggestion = { label: '¿Cómo uso KodikaLab?', icon: 'book', send: '¿Cómo uso KodikaLab?' };

const SUGGESTIONS: Record<'coach' | 'practitioner', Suggestion[]> = {
  coach: [
    HOW_TO,
    { label: '¿En qué temas está más débil mi grupo?', icon: 'target', send: '¿En qué temas está más débil mi grupo?' },
    { label: 'Recomiéndame problemas para que practique mi grupo', icon: 'trend', send: 'Recomiéndame problemas para que practique mi grupo' },
    { label: 'Recomiéndame problemas para un integrante', icon: 'target', prefill: 'Recomiéndame problemas para el integrante ' },
    { label: 'Llévame a las solicitudes de ingreso', icon: 'code', send: 'Llévame a las solicitudes de ingreso a mis grupos' },
  ],
  practitioner: [
    HOW_TO,
    { label: 'Explícame un algoritmo', icon: 'code', prefill: 'Explícame cómo funciona este algoritmo: ' },
    { label: 'Ayúdame con un problema', icon: 'target', prefill: 'Dame pistas, sin la solución completa, para este problema: ' },
    { label: 'Recomiéndame práctica', icon: 'trend', send: 'Recomiéndame problemas para practicar según mi nivel' },
    { label: 'Analiza mi perfil de Codeforces', icon: 'trend', send: 'Analiza mi perfil de Codeforces: cómo voy y qué debería mejorar' },
  ],
};

const ICONS: Record<Suggestion['icon'], string> = {
  book: 'M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5A1.5 1.5 0 0 1 4 17.5zM13 4h5.5c.8 0 1.5.7 1.5 1.5v12c0 .8-.7 1.5-1.5 1.5H13z',
  code: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  target: 'M12 3a9 9 0 1 0 9 9M12 7.5a4.5 4.5 0 1 0 4.5 4.5M12 12l7-7M16 4h4v4',
  trend: 'M4 17l5-5 4 3 7-8M15 7h5v5',
};

const TOPICS = [
  'Implementación', 'Matemática', 'Voraces', 'Programación dinámica', 'Grafos', 'Árboles', 'Búsqueda binaria',
  'Estructuras de datos', 'Cadenas', 'Teoría de números',
];
const DIFFICULTIES = ['800-1000', '1100-1300', '1400-1600', '1700-1900', '2000-2400'];

/** Ready-made requests of the signed-in role. */
@Component({
  selector: 'app-agent-suggestions',
  host: { class: 'grid w-full grid-cols-[repeat(auto-fit,minmax(min(170px,100%),1fr))] gap-3' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (suggestion of suggestions[coach() ? 'coach' : 'practitioner']; track suggestion.label) {
    <button type="button" class="kl-agent-card" [disabled]="store.sending()" (click)="choose(suggestion)">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="shrink-0 text-kl-accent-text" aria-hidden="true">
        <path [attr.d]="icons[suggestion.icon]" />
      </svg>
      <span class="min-w-0">{{ suggestion.label }}</span>
    </button>
  }`,
})
export class AgentSuggestions {
  readonly coach = input.required<boolean>();
  /** Text to finish in the message box. */
  readonly prefill = output<string>();
  protected readonly store = inject(AgentChatStore);
  protected readonly suggestions = SUGGESTIONS;
  protected readonly icons = ICONS;

  protected choose(suggestion: Suggestion): void {
    if (suggestion.send) this.store.send(suggestion.send);
    else if (suggestion.prefill) this.prefill.emit(suggestion.prefill);
  }
}

/** Builds one complete request for problems from a few criteria. */
@Component({
  selector: 'app-agent-criteria',
  imports: [MatButtonModule],
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<form class="grid grid-cols-1 items-end gap-2 min-[400px]:grid-cols-2" (submit)="ask($event)">
    @if (!coach()) {
      <label class="flex min-w-0 flex-col gap-1 text-xs text-kl-muted">
        Objetivo
        <select name="goal" class="kl-agent-select" (change)="goal.set($any($event.target).value)">
          <option value="practice">Practicar</option>
          <option value="contest">Prepararme para un concurso</option>
        </select>
      </label>
    }
    <label class="flex min-w-0 flex-col gap-1 text-xs text-kl-muted">
      Tema
      <select name="topic" class="kl-agent-select" (change)="topic.set($any($event.target).value)">
        <option value="" [selected]="!topic()">Cualquier tema</option>
        @for (option of topics(); track option) {
          <option [value]="option" [selected]="option === topic()">{{ option }}</option>
        }
      </select>
    </label>
    <label class="flex min-w-0 flex-col gap-1 text-xs text-kl-muted">
      Dificultad
      <select name="difficulty" class="kl-agent-select" (change)="difficulty.set($any($event.target).value)">
        <option value="">Sin preferencia</option>
        @for (option of difficulties; track option) {
          <option [value]="option">{{ option }}</option>
        }
      </select>
    </label>
    <button mat-flat-button type="submit" [disabled]="store.sending()">Pedir</button>
  </form>`,
})
export class AgentCriteria {
  readonly coach = input.required<boolean>();
  protected readonly store = inject(AgentChatStore);
  private readonly teamApi = inject(TeamApi);
  /** The topics of the team the coach has selected, when the API offers them; otherwise the fixed list. */
  private readonly teamTopics = toSignal(
    toObservable(computed(() => (this.coach() ? this.store.teamId() : null))).pipe(
      switchMap((id) => id === null ? of<string[]>([]) : this.teamApi.topics(id).pipe(
        map((report) => [...new Set(report.topics.map((topic) => topic.topicName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))),
        catchError(() => of<string[]>([])),
      )),
    ),
    { initialValue: [] as string[] },
  );
  protected readonly topics = computed(() => (this.teamTopics().length ? this.teamTopics() : TOPICS));
  protected readonly difficulties = DIFFICULTIES;
  protected readonly goal = signal<'practice' | 'contest'>('practice');
  protected readonly topic = signal('');
  protected readonly difficulty = signal('');

  constructor() {
    // A chosen topic that the new list does not have would be sent without being visible.
    effect(() => {
      const options = this.topics();
      untracked(() => {
        if (this.topic() && !options.includes(this.topic())) this.topic.set('');
      });
    });
  }

  protected ask(event: Event): void {
    event.preventDefault();
    const [from, to] = this.difficulty().split('-');
    const request = [
      this.coach()
        ? 'Recomiéndame problemas para que practique mi grupo'
        : this.goal() === 'contest'
          ? 'Prepárame un plan para un concurso, con calentamiento, problemas de mi nivel y desafíos'
          : 'Recomiéndame problemas para practicar',
      this.topic() && `sobre el tema ${this.topic()}`,
      from && `con dificultad entre ${from} y ${to}`,
    ].filter(Boolean).join(', ');
    this.store.send(`${request}.`);
  }
}
