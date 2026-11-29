import { Injectable, computed, inject, linkedSignal } from '@angular/core';
import { AgentProblem } from './agent-api';
import { Session } from './session';

const key = (problem: AgentProblem) => String(problem.problemId ?? problem.url ?? problem.title);

/** Problems the coach chose in the chat, waiting for the assignment screen (open already or opened next). */
@Injectable({ providedIn: 'root' })
export class RecommendationHandoff {
  private readonly session = inject(Session);
  private readonly identity = computed(() => `${this.session.demo() ?? ''}|${this.session.account()?.email ?? ''}`);
  private readonly queue = linkedSignal<string, AgentProblem[]>({ source: this.identity, computation: () => [] });

  readonly pending = this.queue.asReadonly();

  offer(problems: AgentProblem[]): void {
    this.queue.update((current) => {
      const unique = new Map([...current, ...problems].map((problem) => [key(problem), problem]));
      return [...unique.values()];
    });
  }

  /** Returns what is waiting and forgets it. */
  take(): AgentProblem[] {
    const problems = this.queue();
    if (problems.length) this.queue.set([]);
    return problems;
  }

  clear(): void {
    this.queue.set([]);
  }
}
