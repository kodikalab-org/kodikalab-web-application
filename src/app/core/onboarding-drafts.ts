import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';

/** Same key `ProfileApi.reset()` clears on login, logout and expired sessions. */
export const DRAFT_KEY = 'kodikalab.onboarding.draft';

export interface AcademicDraft { codigo: string; carrera: string; ciclo: string; distrito: string; }
export interface CompetitiveDraft {
  nivel: string | null; experiencia: number | null; franja: string | null; dias: string[]; objetivo: string | null;
}
export interface CoachDraft { especialidad: string; organizacion: string; anios: number | null; sugerencias: string[]; }

const empty = () => ({
  academic: { codigo: '', carrera: '', ciclo: '', distrito: '' } as AcademicDraft,
  competitive: { nivel: null, experiencia: null, franja: null, dias: [], objetivo: null } as CompetitiveDraft,
  coach: { especialidad: '', organizacion: '', anios: null, sugerencias: [] } as CoachDraft,
});
type Drafts = ReturnType<typeof empty>;

/**
 * Onboarding wizard answers. They live in sessionStorage so Atrás, browser back and a refresh keep them;
 * memory is only the fallback when storage is unavailable. Lazy chunk: only the wizard pages use it.
 */
@Injectable({ providedIn: 'root' })
export class OnboardingDrafts {
  private readonly storage = inject(DOCUMENT).defaultView?.sessionStorage;
  private memory = empty();

  get academic(): AcademicDraft { return this.read().academic; }
  set academic(value: AcademicDraft) { this.write('academic', value); }
  get competitive(): CompetitiveDraft { return this.read().competitive; }
  set competitive(value: Partial<CompetitiveDraft>) { this.write('competitive', value); }
  get coach(): CoachDraft { return this.read().coach; }
  set coach(value: Partial<CoachDraft>) { this.write('coach', value); }

  private read(): Drafts {
    try {
      const raw = this.storage?.getItem(DRAFT_KEY);
      if (this.storage) {
        const saved = raw ? JSON.parse(raw) : {};
        const base = empty();
        return { academic: { ...base.academic, ...saved.academic }, competitive: { ...base.competitive, ...saved.competitive },
          coach: { ...base.coach, ...saved.coach } };
      }
    } catch { /* Unavailable or corrupt storage: use the in-memory copy. */ }
    return this.memory;
  }

  private write<K extends keyof Drafts>(key: K, value: Partial<Drafts[K]>): void {
    this.memory = { ...this.read(), [key]: { ...empty()[key], ...value } };
    try { this.storage?.setItem(DRAFT_KEY, JSON.stringify(this.memory)); } catch { /* memory still works */ }
  }
}
