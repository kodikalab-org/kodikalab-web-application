import { AttemptInfo, verdictText } from './problems-api';

const attempt = (overrides: Partial<AttemptInfo>): AttemptInfo => ({
  resolutionId: 1, verdict: 'ERROR', language: 'C++17', submittedAt: '2026-10-29T20:14:00Z', evidenceUrl: null,
  ...overrides,
});

describe('verdictText', () => {
  it.each([
    ['WRONG_ANSWER', 10, 'Wrong answer en el test 11'],
    ['TIME_LIMIT_EXCEEDED', 0, 'Time limit exceeded en el test 1'],
    ['MEMORY_LIMIT_EXCEEDED', 4, 'Memory limit exceeded en el test 5'],
    ['RUNTIME_ERROR', 2, 'Runtime error en el test 3'],
    ['COMPILATION_ERROR', 0, 'Compilation error'],
    ['OK', 65, 'Accepted'],
    ['TESTING', 3, 'En evaluación'],
    ['SOME_NEW_VERDICT', 3, 'Some new verdict'],
  ])('shows %s after %i passed tests as "%s"', (externalVerdict, passedTests, expected) => {
    expect(verdictText(attempt({ externalVerdict, passedTests }))).toBe(expected);
  });

  it('omits the test number when Codeforces did not send it', () => {
    expect(verdictText(attempt({ externalVerdict: 'WRONG_ANSWER', passedTests: null }))).toBe('Wrong answer');
  });

  it('keeps the platform label for attempts declared by hand', () => {
    expect(verdictText(attempt({ verdict: 'TLE' }))).toBe('Tiempo excedido');
  });
});
