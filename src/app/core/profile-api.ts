import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { API_URL, CoachRequest, PractitionerRequest, Profile, ProfileResponse } from './api';

const DRAFT_KEY = 'kodikalab.onboarding.draft';

export interface AcademicDraft { codigo: string; carrera: string; ciclo: string; distrito: string; }
export interface CompetitiveDraft {
  nivel: string | null; experiencia: number | null; franja: string | null; dias: string[]; objetivo: string | null;
}
export interface CoachDraft { especialidad: string; organizacion: string; anios: number | null; sugerencias: string[]; }

const emptyAcademic = (): AcademicDraft => ({ codigo: '', carrera: '', ciclo: '', distrito: '' });
const emptyCompetitive = (): CompetitiveDraft => ({ nivel: null, experiencia: null, franja: null, dias: [], objetivo: null });
const emptyCoach = (): CoachDraft => ({ especialidad: '', organizacion: '', anios: null, sugerencias: [] });

@Injectable({ providedIn: 'root' })
export class ProfileApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);
  private readonly document = inject(DOCUMENT);
  readonly profile = signal<Profile | null>(null);
  readonly message = signal('');
  // Drafts live in memory and in sessionStorage (so a refresh keeps them); reset() clears both.
  private academicDraft = emptyAcademic();
  private competitiveDraft = emptyCompetitive();
  private coachDraft = emptyCoach();

  constructor() { this.restoreDrafts(); }

  get academic(): AcademicDraft { return this.academicDraft; }
  set academic(value: AcademicDraft) { this.academicDraft = { ...emptyAcademic(), ...value }; this.persistDrafts(); }
  get competitive(): CompetitiveDraft { return this.competitiveDraft; }
  set competitive(value: Partial<CompetitiveDraft>) {
    this.competitiveDraft = { ...emptyCompetitive(), ...value, dias: [...(value.dias ?? [])] };
    this.persistDrafts();
  }
  get coach(): CoachDraft { return this.coachDraft; }
  set coach(value: Partial<CoachDraft>) {
    this.coachDraft = { ...emptyCoach(), ...value, sugerencias: [...(value.sugerencias ?? [])] };
    this.persistDrafts();
  }

  load() {
    return this.http.get<ProfileResponse>(`${this.url}/users/me`, { timeout: 15000 }).pipe(
      tap((response) => this.profile.set(response.profile)),
    );
  }
  save(body: PractitionerRequest | CoachRequest) {
    return this.http.put<ProfileResponse>(`${this.url}/users/me`, body, { timeout: 15000 }).pipe(
      tap((response) => { this.profile.set(response.profile); this.message.set(response.message); }),
    );
  }
  reset(): void {
    this.profile.set(null);
    this.message.set('');
    this.academicDraft = emptyAcademic();
    this.competitiveDraft = emptyCompetitive();
    this.coachDraft = emptyCoach();
    try { this.document.defaultView?.sessionStorage.removeItem(DRAFT_KEY); } catch { /* optional */ }
  }

  private persistDrafts(): void {
    try {
      this.document.defaultView?.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
        academic: this.academicDraft, competitive: this.competitiveDraft, coach: this.coachDraft,
      }));
    } catch { /* Storage may be disabled: the in-memory draft still works. */ }
  }

  private restoreDrafts(): void {
    try {
      const raw = this.document.defaultView?.sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      this.academicDraft = { ...emptyAcademic(), ...saved.academic };
      this.competitiveDraft = { ...emptyCompetitive(), ...saved.competitive };
      this.coachDraft = { ...emptyCoach(), ...saved.coach };
    } catch { /* Corrupt or unavailable storage: start with empty drafts. */ }
  }
}
