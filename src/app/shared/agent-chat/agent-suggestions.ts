import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { AgentChatStore } from '../../core/agent-chat-store';

/** The assistant has no memory, so every suggestion is a complete request on its own. */
const SUGGESTIONS = {
  coach: [
    '¿En qué temas está más débil mi equipo?',
    'Recomiéndame problemas para que practique mi equipo',
    'Llévame a las solicitudes de ingreso a mis grupos',
  ],
  practitioner: [
    'Recomiéndame problemas para practicar según mi nivel',
    'Prepárame un plan para un concurso, con calentamiento, problemas de mi nivel y desafíos',
    'Busco un grupo de entrenamiento',
    '¿Cómo uso KodikaLab?',
  ],
};

const TOPICS = [
  'Implementación', 'Matemática', 'Voraces', 'Programación dinámica', 'Grafos', 'Árboles', 'Búsqueda binaria',
  'Estructuras de datos', 'Cadenas', 'Teoría de números',
];
const DIFFICULTIES = ['800-1000', '1100-1300', '1400-1600', '1700-1900', '2000-2400'];

/** Ready-made requests of the signed-in role. */
@Component({
  selector: 'app-agent-suggestions',
  imports: [MatButtonModule],
  host: { class: 'flex flex-wrap justify-center gap-2' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (suggestion of suggestions[coach() ? 'coach' : 'practitioner']; track suggestion) {
    <button
      mat-stroked-button
      type="button"
      class="h-auto! min-h-9 py-1.5! text-[13px]! whitespace-normal"
      [disabled]="store.sending()"
      (click)="store.send(suggestion)"
    >
      {{ suggestion }}
    </button>
  }`,
})
export class AgentSuggestions {
  readonly coach = input.required<boolean>();
  protected readonly store = inject(AgentChatStore);
  protected readonly suggestions = SUGGESTIONS;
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
        <option value="">Cualquier tema</option>
        @for (option of topics; track option) {
          <option [value]="option">{{ option }}</option>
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
  protected readonly topics = TOPICS;
  protected readonly difficulties = DIFFICULTIES;
  protected readonly goal = signal<'practice' | 'contest'>('practice');
  protected readonly topic = signal('');
  protected readonly difficulty = signal('');

  protected ask(event: Event): void {
    event.preventDefault();
    const [from, to] = this.difficulty().split('-');
    const request = [
      this.coach()
        ? 'Recomiéndame problemas para que practique mi equipo'
        : this.goal() === 'contest'
          ? 'Prepárame un plan para un concurso, con calentamiento, problemas de mi nivel y desafíos'
          : 'Recomiéndame problemas para practicar',
      this.topic() && `sobre el tema ${this.topic()}`,
      from && `con dificultad entre ${from} y ${to}`,
    ].filter(Boolean).join(', ');
    this.store.send(`${request}.`);
  }
}
