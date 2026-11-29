import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { AgentProblem } from './agent-api';
import { RecommendationHandoff } from './recommendation-handoff';
import { Session } from './session';

const problem = (problemId: number | null, url: string): AgentProblem =>
  ({ problemId, url, title: url, topic: 'dp', difficulty: '800', reason: 'r', source: 'CODEFORCES' });

describe('RecommendationHandoff', () => {
  let session: Session;
  let handoff: RecommendationHandoff;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    session = TestBed.inject(Session);
    session.logout();
    session.account.set({ token: 't', email: 'a@kodikalab.test', role: 'COACH', expiresAt: Date.now() + 60_000 });
    handoff = TestBed.inject(RecommendationHandoff);
  });
  afterEach(() => session.logout());

  it('delivers the chosen problems once, joining two offers without duplicates', () => {
    handoff.offer([problem(1, 'a'), problem(null, 'b')]);
    handoff.offer([problem(null, 'b'), problem(1, 'a'), problem(null, 'c')]);
    expect(handoff.take().map((item) => item.url)).toEqual(['a', 'b', 'c']);
    expect(handoff.take()).toEqual([]);
  });

  it('never gives one account the choice of another', () => {
    handoff.offer([problem(1, 'a')]);
    session.account.set({ token: 't', email: 'b@kodikalab.test', role: 'COACH', expiresAt: Date.now() + 60_000 });
    expect(handoff.pending()).toEqual([]);
  });
});
