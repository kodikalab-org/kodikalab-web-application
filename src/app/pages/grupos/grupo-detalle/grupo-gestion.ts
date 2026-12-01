import { Component, effect, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { apiError, fieldErrors } from '../../../core/api';
import { GroupHubApi, UpdateGroupRequest } from '../../../core/group-hub-api';
import { Icon } from '../../../shared/icon/icon';
import { ConfirmarAccion } from '../confirmar-accion';
import { CLASE_TARJETA, VistaGrupo } from './pestanas';

const NIVELES = [
  ['PRINCIPIANTE', 'Principiante'],
  ['INTERMEDIO', 'Intermedio'],
  ['AVANZADO', 'Avanzado'],
] as const;

/** Pestaña «Gestión» (solo el coach dueño): editar el grupo publicado y archivarlo. */
@Component({
  selector: 'app-grupo-gestion',
  imports: [Icon, ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule, ConfirmarAccion],
  styleUrl: '../grupos-material.css',
  template: `
    @if (grupo().status === 'ACTIVO') {
      <form [formGroup]="form" (ngSubmit)="guardar()" novalidate [class]="tarjeta + ' flex flex-col gap-4 p-6'" aria-label="Editar grupo">
        <h2 class="m-0 font-display text-lg">Editar grupo</h2>

        <mat-form-field appearance="outline" class="auth-field" subscriptSizing="dynamic">
          <mat-label>Nombre del grupo</mat-label>
          <input matInput formControlName="name" maxlength="120" />
          @if (form.controls.name.touched && form.controls.name.invalid) {
            <mat-error>Escribe un nombre de hasta 120 caracteres.</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline" class="auth-field" subscriptSizing="dynamic">
          <mat-label>Descripción</mat-label>
          <textarea matInput rows="3" formControlName="description" maxlength="500"></textarea>
        </mat-form-field>

        <div class="grid gap-4 sm:grid-cols-2">
          <mat-form-field appearance="outline" class="auth-field" subscriptSizing="dynamic">
            <mat-label>Nivel esperado</mat-label>
            <mat-select formControlName="expectedLevel">
              @for (nivel of niveles; track nivel[0]) {
                <mat-option [value]="nivel[0]">{{ nivel[1] }}</mat-option>
              }
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline" class="auth-field" subscriptSizing="dynamic">
            <mat-label>Visibilidad</mat-label>
            <mat-select formControlName="visibility">
              <mat-option value="PUBLICO">Público</mat-option>
              <mat-option value="PROTEGIDO">Protegido</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline" class="auth-field" subscriptSizing="dynamic">
            <mat-label>Horario de sesiones</mat-label>
            <input matInput formControlName="sessionSchedule" maxlength="200" />
          </mat-form-field>

          <mat-form-field appearance="outline" class="auth-field" subscriptSizing="dynamic">
            <mat-label>Cupo máximo</mat-label>
            <input matInput type="number" formControlName="maxCapacity" min="1" max="1000" />
            @if (form.controls.maxCapacity.touched && form.controls.maxCapacity.invalid) {
              <mat-error>El cupo debe ser un entero entre {{ cupoMinimo() }} y 1000 (no puede bajar de los integrantes actuales).</mat-error>
            }
          </mat-form-field>
        </div>

        @if (aviso(); as aviso) {
          <p
            [attr.role]="aviso.tipo === 'error' ? 'alert' : 'status'"
            class="m-0 rounded-xl border border-solid p-3 text-sm"
            [class]="aviso.tipo === 'ok' ? 'border-green-400 bg-green-400/10 text-green-300' : 'border-kl-danger bg-kl-danger/10'"
          >
            {{ aviso.texto }}
          </p>
        }

        <div>
          <button mat-flat-button type="submit" [disabled]="guardando()"><app-icon name="save" />{{ guardando() ? 'Guardando…' : 'Guardar cambios' }}</button>
        </div>
      </form>

      <section [class]="tarjeta + ' mt-5 flex flex-wrap items-center justify-between gap-4 p-6'" aria-label="Archivar grupo">
        <div class="max-w-[560px]">
          <h2 class="mt-0 mb-1 font-display text-lg">Archivar grupo</h2>
          <p class="m-0 text-sm text-kl-body">Un grupo archivado deja de aparecer en Explorar y no admite nuevos ingresos. Esta acción no se puede deshacer.</p>
        </div>
        <button mat-stroked-button type="button" class="text-red-300" (click)="confirmandoArchivo.set(true)"><app-icon name="trash" />Archivar grupo</button>
      </section>
    } @else {
      <p class="rounded-2xl bg-kl-surface-raised p-10 text-center text-sm text-kl-muted">Este grupo está archivado y ya no se puede editar.</p>
    }

    @if (confirmandoArchivo()) {
      <app-confirmar-accion
        titulo="¿Archivar este grupo?"
        mensaje="Los integrantes conservarán su historial, pero nadie más podrá unirse. No podrás volver a publicarlo."
        confirmarTexto="Archivar grupo"
        ocupadoTexto="Archivando…"
        [ocupado]="archivando()"
        [error]="errorArchivo()"
        (confirmar)="archivar()"
        (cancelar)="cancelarArchivo()"
      />
    }
  `,
})
export class GrupoGestion {
  private readonly api = inject(GroupHubApi);

  readonly grupo = input.required<VistaGrupo>();
  /** El grupo cambió en el servidor (editado o archivado): la página debe recargarlo. */
  readonly cambiado = output<void>();

  protected readonly tarjeta = CLASE_TARJETA;
  protected readonly niveles = NIVELES;
  protected readonly guardando = signal(false);
  protected readonly aviso = signal<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  protected readonly confirmandoArchivo = signal(false);
  protected readonly archivando = signal(false);
  protected readonly errorArchivo = signal('');

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120), Validators.pattern(/\S/)] }),
    description: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
    expectedLevel: new FormControl('INTERMEDIO', { nonNullable: true }),
    sessionSchedule: new FormControl('', { nonNullable: true, validators: Validators.maxLength(200) }),
    maxCapacity: new FormControl<number | null>(null, [Validators.required, Validators.min(1), Validators.max(1000), Validators.pattern(/^\d+$/)]),
    visibility: new FormControl<'PUBLICO' | 'PROTEGIDO'>('PUBLICO', { nonNullable: true }),
  });

  constructor() {
    effect(() => {
      const grupo = this.grupo();
      this.form.reset({
        name: grupo.name,
        description: grupo.description ?? '',
        expectedLevel: grupo.expectedLevel ?? 'INTERMEDIO',
        sessionSchedule: grupo.sessionSchedule ?? '',
        maxCapacity: grupo.maxCapacity,
        visibility: grupo.visibility === 'PROTEGIDO' ? 'PROTEGIDO' : 'PUBLICO',
      });
      this.form.controls.maxCapacity.setValidators([
        Validators.required,
        Validators.min(Math.max(1, grupo.activeMembers ?? 1)),
        Validators.max(1000),
        Validators.pattern(/^\d+$/),
      ]);
      this.form.controls.maxCapacity.updateValueAndValidity();
    });
  }

  protected cupoMinimo(): number {
    return Math.max(1, this.grupo().activeMembers ?? 1);
  }

  protected guardar(): void {
    if (this.guardando()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const valor = this.form.getRawValue();
    const cuerpo: UpdateGroupRequest = {
      name: valor.name.trim(),
      description: valor.description.trim() || null,
      expectedLevel: valor.expectedLevel,
      sessionSchedule: valor.sessionSchedule.trim() || null,
      maxCapacity: Number(valor.maxCapacity),
      visibility: valor.visibility,
    };
    this.guardando.set(true);
    this.aviso.set(null);
    this.api.update(this.grupo().groupId, cuerpo).subscribe({
      next: () => {
        this.guardando.set(false);
        this.aviso.set({ tipo: 'ok', texto: 'Guardamos los cambios del grupo.' });
        this.cambiado.emit();
      },
      error: (error: unknown) => {
        this.guardando.set(false);
        const detalle = Object.values(fieldErrors(error)).join(' ');
        this.aviso.set({ tipo: 'error', texto: [apiError(error), detalle].filter(Boolean).join(' ') });
      },
    });
  }

  protected cancelarArchivo(): void {
    this.confirmandoArchivo.set(false);
    this.errorArchivo.set('');
  }

  protected archivar(): void {
    if (this.archivando()) return;
    this.archivando.set(true);
    this.errorArchivo.set('');
    this.api.archive(this.grupo().groupId).subscribe({
      next: () => {
        this.archivando.set(false);
        this.confirmandoArchivo.set(false);
        this.cambiado.emit();
      },
      error: (error: unknown) => {
        this.archivando.set(false);
        this.errorArchivo.set(apiError(error));
      },
    });
  }
}
