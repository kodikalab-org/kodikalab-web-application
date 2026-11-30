import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { API_URL, CoachRequest, PractitionerRequest, Profile, ProfileResponse } from './api';

/** Key of the onboarding drafts kept by `OnboardingDrafts`; cleared with the profile. */
const DRAFT_KEY = 'kodikalab.onboarding.draft';

@Injectable({ providedIn: 'root' })
export class ProfileApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);
  private readonly document = inject(DOCUMENT);
  readonly profile = signal<Profile | null>(null);
  readonly message = signal('');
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
    this.document.defaultView?.sessionStorage?.removeItem(DRAFT_KEY);
  }
}
