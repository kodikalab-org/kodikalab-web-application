import { Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Subscription } from 'rxjs';
import { problemsError } from '../../../../../core/problems-api';
import { CodeforcesVerification, TeamApi } from '../../../../../core/team-api';
import { plural } from '../../../../../shared/plural';

export const POLL_DELAY_MS = 5000;
/** Requests per click while Codeforces is judging; about a minute in total. */
export const POLL_ATTEMPTS = 12;

/** Brings the real verdicts of one assigned problem from the practitioner's Codeforces submissions. */
@Component({
  selector: 'app-verificar-codeforces',
  imports: [MatButtonModule],
  host: { class: 'block' },
  template: `<button
      mat-flat-button
      type="button"
      [class]="compact() ? 'text-[13px]' : 'h-12 w-full text-base'"
      [disabled]="blocked() !== null || verifying()"
      (click)="verify()"
    >
      @if (verifying()) {
        <span class="kl-spinner mr-2 inline-block align-middle" aria-hidden="true"></span>Verificando…
      } @else {
        Verificar en Codeforces
      }
    </button>
    @if (blocked(); as reason) {
      <p class="mt-2 mb-0 text-xs text-kl-muted">{{ reason }}</p>
    }
    <p class="mt-2 mb-0 text-[13px] text-kl-body empty:hidden" role="status">{{ message() }}</p>
    @if (error(); as detail) {
      <p class="mt-2 mb-0 text-[13px] text-kl-danger" role="alert">{{ detail }}</p>
    }`,
})
export class VerificarCodeforces {
  private readonly api = inject(TeamApi);

  readonly teamId = input.required<number | null>();
  readonly competitionProblemId = input.required<number>();
  /** Why verification is not available, or `null` when it is. */
  readonly blocked = input<string | null>(null);
  /** Small button for a table row. */
  readonly compact = input(false);
  /** The stored attempts may have changed. */
  readonly verified = output<void>();

  protected readonly verifying = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal<string | null>(null);

  private request?: Subscription;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
    // Another problem or team: whatever was running belongs to the previous one.
    effect(() => {
      this.competitionProblemId();
      this.teamId();
      untracked(() => {
        this.stop();
        this.verifying.set(false);
        this.message.set('');
        this.error.set(null);
      });
    });
  }

  protected verify(): void {
    if (this.verifying() || this.blocked() !== null) return;
    this.verifying.set(true);
    this.message.set('');
    this.error.set(null);
    this.ask(1);
  }

  private ask(attempt: number): void {
    const team = this.teamId();
    if (team === null) return;
    this.request = this.api.verifyOnCodeforces(team, this.competitionProblemId()).subscribe({
      next: (result) => {
        this.verified.emit();
        if (result.pending && attempt < POLL_ATTEMPTS) {
          this.message.set('Codeforces todavía está evaluando tu envío. Volvemos a consultar en unos segundos.');
          this.timer = setTimeout(() => this.ask(attempt + 1), POLL_DELAY_MS);
          return;
        }
        this.verifying.set(false);
        this.message.set(this.summary(result));
      },
      error: (failure) => {
        this.verifying.set(false);
        this.message.set('');
        this.error.set(problemsError(failure));
      },
    });
  }

  private summary(result: CodeforcesVerification): string {
    if (result.pending) return 'Sigue en evaluación. Vuelve a verificar en unos minutos.';
    if (result.found === 0) {
      return `No encontramos envíos de ${result.handle} para este problema entre el inicio y el fin de la competencia.`;
    }
    return `Encontramos ${plural(result.found, 'envío')} de ${result.handle}.`;
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.request?.unsubscribe();
  }
}
