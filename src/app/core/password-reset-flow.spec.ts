import { TestBed } from '@angular/core/testing';
import { PasswordResetFlow } from './password-reset-flow';

describe('Password reset across a reload', () => {
  const reload = () => {
    TestBed.tick();
    TestBed.resetTestingModule();
    return TestBed.inject(PasswordResetFlow);
  };
  beforeEach(() => sessionStorage.clear());
  afterEach(() => sessionStorage.clear());

  it('keeps the email, so the code step stays open, but never the code', () => {
    const flow = TestBed.inject(PasswordResetFlow);
    flow.email.set('ana@upc.edu.pe');
    flow.code.set('123456');
    flow.codeVerified.set(true);

    const next = reload();

    expect(next.email()).toBe('ana@upc.edu.pe');
    expect(next.code()).toBe('');
    expect(next.codeVerified()).toBe(false);
    expect(JSON.stringify(sessionStorage)).not.toContain('123456');
  });

  it('forgets the email once the flow is reset', () => {
    const flow = TestBed.inject(PasswordResetFlow);
    flow.email.set('ana@upc.edu.pe');
    TestBed.tick();
    flow.reset();
    expect(reload().email()).toBe('');
  });
});
