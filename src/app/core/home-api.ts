import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { API_URL } from './api';
import { TopicProgressResponse, isValidTopicProgress } from './topic-progress-api';

/** Read-only calls the dashboard needs per group, without the single-team state of `TopicProgressApi`. */
@Injectable({ providedIn: 'root' })
export class HomeApi {
  private readonly http = inject(HttpClient);
  private readonly url = inject(API_URL);

  /** Topic progress of the signed-in practitioner in one group; rejects an inconsistent response. */
  topicProgress(teamId: number) {
    return this.http
      .get<unknown>(`${this.url}/analytics/teams/${teamId}/progress/me/topics`, { timeout: 15000 })
      .pipe(map((response): TopicProgressResponse => {
        if (!isValidTopicProgress(response) || response.teamId !== teamId) throw new Error('inconsistent');
        return response;
      }));
  }
}
