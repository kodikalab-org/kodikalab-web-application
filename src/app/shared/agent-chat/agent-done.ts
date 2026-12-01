import { Injectable, inject, linkedSignal } from '@angular/core';
import { AgentProblem } from '../../core/agent-api';
import { AgentChatStore, readStorage, writeStorage } from '../../core/agent-chat-store';

const DONE_PREFIX = 'kodikalab.agent-done.';

type Done = Record<string, string[]>;

function read(email: string): Done {
  if (!email) return {};
  try {
    const stored: unknown = JSON.parse(readStorage(DONE_PREFIX + email) ?? '{}');
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
    return Object.fromEntries(Object.entries(stored).filter(
      (entry): entry is [string, string[]] => Array.isArray(entry[1]) && entry[1].every((key) => typeof key === 'string')));
  } catch {
    return {};
  }
}

/** Identifies a proposed problem inside its conversation. */
export function problemKey(problem: AgentProblem): string {
  return problem.problemId !== null && problem.problemId !== undefined
    ? `p${problem.problemId}`
    : problem.url ?? problem.title;
}

/** The "Hecho" marks of the contest plans, by conversation and problem, kept in this browser. */
@Injectable({ providedIn: 'root' })
export class AgentDoneMarks {
  private readonly store = inject(AgentChatStore);
  private readonly done = linkedSignal({ source: this.store.email, computation: (email: string) => read(email) });

  isDone(problem: AgentProblem): boolean {
    const id = this.store.activeChatId();
    return !!id && (this.done()[id] ?? []).includes(problemKey(problem));
  }

  /** Saved per conversation, so reopening it keeps the count of a plan. */
  setDone(problem: AgentProblem, value: boolean): void {
    const id = this.store.activeChatId();
    if (!id) return;
    const key = problemKey(problem);
    const others = (this.done()[id] ?? []).filter((item) => item !== key);
    this.save({ ...this.done(), [id]: value ? [...others, key] : others });
  }

  /** Marks of a conversation that was deleted. */
  forget(id: string): void {
    const { [id]: _gone, ...rest } = this.done();
    this.save(rest);
  }

  private save(done: Done): void {
    const compact = Object.fromEntries(Object.entries(done).filter(([, keys]) => keys.length));
    this.done.set(compact);
    const email = this.store.email();
    if (email) writeStorage(DONE_PREFIX + email, Object.keys(compact).length ? JSON.stringify(compact) : null);
  }
}
