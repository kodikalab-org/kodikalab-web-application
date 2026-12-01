import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { apiError, apiErrorCode, fieldErrors } from '../../../core/api';
import { CompetitionsApi } from '../../../core/competitions-api';

/** Error text for a failed `POST /competitions/{id}/access`, using the backend message for a wrong key. */
export function keyErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 403 && apiErrorCode(error) === 'CONTEST_KEY_INVALID') {
      const message = (error.error as { message?: unknown } | null)?.message;
      return typeof message === 'string' && message.trim() ? message : 'La clave de acceso es incorrecta';
    }
    if (error.status === 400) return fieldErrors(error)['accessKey'] ?? 'Ingresa la clave de acceso.';
  }
  return apiError(error);
}

/** Inline card asking for the private-contest key; emits `unlocked` once the backend grants access. */
@Component({
  selector: 'app-contest-key-form',
  imports: [ReactiveFormsModule],
  template: `
    <form
      class="kl-card mx-auto flex w-full max-w-[460px] flex-col gap-3 rounded-2xl border border-solid border-[var(--kl-line)] bg-[var(--kl-card-to)]/70 p-6"
      novalidate
      (submit)="$event.preventDefault(); submit()"
    >
      <h2 class="m-0 flex items-center gap-2 text-lg font-medium">
        <span aria-hidden="true">🔒</span> Concurso privado
      </h2>
      <p class="m-0 text-sm text-kl-body wrap-anywhere">
        @if (contestName()) {
          «{{ contestName() }}» pide una clave de acceso.
        } @else {
          Este concurso pide una clave de acceso.
        }
        Pídesela a tu coach para ver los problemas y el marcador.
      </p>
      <label class="text-sm">
        Clave de acceso
        <input
          type="password"
          autocomplete="off"
          aria-label="Clave de acceso"
          [formControl]="key"
          [attr.aria-invalid]="error() ? 'true' : null"
          class="mt-1.5 h-11 w-full rounded-xl border border-solid border-kl-border-strong bg-white/4 px-3 text-kl-heading outline-none focus:border-kl-accent-text"
        />
      </label>
      @if (error()) {
        <p role="alert" class="m-0 rounded-lg border border-solid border-kl-danger bg-kl-danger/10 p-3 text-sm">{{ error() }}</p>
      }
      <button
        type="submit"
        class="cursor-pointer rounded-full border-0 bg-linear-to-b from-[var(--kl-cta-from)] to-[var(--kl-cta-to)] px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
        [disabled]="saving()"
      >
        {{ saving() ? 'Verificando…' : 'Entrar al concurso' }}
      </button>
    </form>
  `,
})
export class ContestKeyForm {
  private readonly api = inject(CompetitionsApi);
  private readonly destroyRef = inject(DestroyRef);

  readonly competitionId = input.required<number>();
  readonly contestName = input('');
  readonly unlocked = output<void>();

  protected readonly key = new FormControl('', { nonNullable: true });
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected submit() {
    if (this.saving()) return;
    const accessKey = this.key.value;
    if (!accessKey.trim()) {
      this.error.set('Ingresa la clave de acceso.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api
      .unlock(this.competitionId(), accessKey)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.unlocked.emit();
        },
        error: (e: unknown) => {
          this.saving.set(false);
          this.error.set(keyErrorMessage(e));
        },
      });
  }
}
