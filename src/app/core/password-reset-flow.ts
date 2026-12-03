import { Injectable, effect, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

export type PasoRecuperacion = 'correo' | 'codigo' | 'nueva';

/** Per tab, so that reloading the code step (for instance after checking the mail on a phone) stays on it. */
const EMAIL_KEY = 'kodikalab.reset-email';

function storedEmail(): string {
  try {
    return globalThis.sessionStorage?.getItem(EMAIL_KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * State shared by the three password reset screens. Only the email survives a reload. The code is kept in memory only
 * until the last step, because the backend asks for it again when the new password is set; it is never stored or put
 * in a URL.
 */
@Injectable({ providedIn: 'root' })
export class PasswordResetFlow {
  readonly email = signal(storedEmail());
  readonly code = signal('');
  readonly codeVerified = signal(false);

  constructor() {
    effect(() => {
      const email = this.email();
      try {
        if (email) globalThis.sessionStorage?.setItem(EMAIL_KEY, email);
        else globalThis.sessionStorage?.removeItem(EMAIL_KEY);
      } catch { /* A reload starts the recovery again. */ }
    });
  }

  reset(): void {
    try {
      globalThis.sessionStorage?.removeItem(EMAIL_KEY);
    } catch { /* optional */ }
    this.email.set('');
    this.code.set('');
    this.codeVerified.set(false);
  }
}

/** Keeps the later steps from being opened directly: each one needs the previous step done. */
export const passwordResetStepGuard: CanActivateFn = (route) => {
  const flow = inject(PasswordResetFlow);
  const router = inject(Router);
  const paso = route.data['paso'] as PasoRecuperacion;
  if (paso === 'codigo' && !flow.email()) return router.parseUrl('/recuperar-contrasena');
  if (paso === 'nueva' && !(flow.codeVerified() && flow.code())) {
    return router.parseUrl(flow.email() ? '/recuperar-contrasena/codigo' : '/recuperar-contrasena');
  }
  return true;
};
