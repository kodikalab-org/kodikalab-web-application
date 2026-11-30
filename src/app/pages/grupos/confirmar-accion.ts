import { Component, input, output } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { MatButtonModule } from '@angular/material/button';

/** Diálogo de confirmación para acciones que no se pueden deshacer (salir, archivar). */
@Component({
  selector: 'app-confirmar-accion',
  imports: [A11yModule, MatButtonModule],
  host: { '(document:keydown.escape)': 'cancelar.emit()' },
  template: `
    <div class="fixed inset-0 z-50 overflow-y-auto bg-black/75 px-4 py-[15vh]">
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmar-titulo"
        aria-describedby="confirmar-mensaje"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        class="mx-auto w-full max-w-[460px] rounded-2xl border border-solid border-[var(--kl-line)] bg-kl-surface p-6"
      >
        <h2 id="confirmar-titulo" class="mt-0 mb-2 font-display text-xl">{{ titulo() }}</h2>
        <p id="confirmar-mensaje" class="mt-0 mb-4 text-sm leading-5 text-kl-body">{{ mensaje() }}</p>
        @if (error()) {
          <p role="alert" class="mt-0 mb-4 rounded-xl border border-solid border-kl-danger bg-kl-danger/10 p-3 text-sm">
            {{ error() }}
          </p>
        }
        <div class="flex flex-wrap justify-end gap-3">
          <button mat-stroked-button type="button" [disabled]="ocupado()" (click)="cancelar.emit()">Cancelar</button>
          <button
            mat-flat-button
            type="button"
            [class]="peligro() ? 'bg-red-600 text-white' : ''"
            [disabled]="ocupado()"
            (click)="confirmar.emit()"
          >
            {{ ocupado() ? ocupadoTexto() : confirmarTexto() }}
          </button>
        </div>
      </section>
    </div>
  `,
})
export class ConfirmarAccion {
  readonly titulo = input.required<string>();
  readonly mensaje = input.required<string>();
  readonly confirmarTexto = input.required<string>();
  readonly ocupadoTexto = input('Procesando…');
  readonly peligro = input(true);
  readonly ocupado = input(false);
  readonly error = input('');

  readonly confirmar = output<void>();
  readonly cancelar = output<void>();
}
