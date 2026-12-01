import { Icon } from '../../../../shared/icon/icon';
import { AsyncPipe } from '@angular/common';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatToolbarModule } from '@angular/material/toolbar';
import { firstValueFrom, map, tap } from 'rxjs';
import { ProfileApi } from '../../../../core/profile-api';
import { OnboardingDrafts } from '../../../../core/onboarding-drafts';
import { Session } from '../../../../core/session';
import { apiError } from '../../../../core/api';
import { plural } from '../../../../shared/plural';
import { SiteFooter } from '../../../../shared/site-footer/site-footer';

@Component({
  selector: 'app-onboarding-presentacion',
  imports: [Icon, 
    SiteFooter,
    AsyncPipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatToolbarModule,
  ],
  templateUrl: './presentacion.html',
  styleUrl: './presentacion.css',
})
export class OnboardingPresentacion {
  protected readonly session = inject(Session);
  private readonly profiles = inject(ProfileApi);
  private readonly drafts = inject(OnboardingDrafts);
  private readonly router = inject(Router);
  // The app runs without zone.js: HTTP results must notify the view explicitly.
  private readonly cdr = inject(ChangeDetectorRef);
  protected busy = false;
  protected error = '';
  protected get resumenVistaPrevia(): string {
    if (this.session.demo()) return 'Coach · Grafos y Programación Dinámica · Club de Programación Competitiva · 4 años';
    const { especialidad, organizacion, anios } = this.drafts.coach;
    return ['Coach', especialidad, organizacion, anios === null ? '' : plural(anios, 'año')].filter(Boolean).join(' · ');
  }
  protected async guardar(omitir = false): Promise<void> {
    if (this.busy || (!omitir && this.form.invalid)) return;
    if (this.session.demo()) { await this.router.navigateByUrl('/onboarding/coach/completado'); return; }
    const draft = this.drafts.coach;
    if (!draft.especialidad || draft.anios === null) { await this.router.navigateByUrl('/onboarding/coach/experiencia'); return; }
    this.busy = true;
    this.error = '';
    try {
      await firstValueFrom(this.profiles.save({ especialidadPrincipal: draft.especialidad,
        organizacionClub: draft.organizacion || null, aniosExperiencia: draft.anios,
        presentacion: omitir ? this.presentacionGuardada() : this.form.controls.presentacion.value || null }));
      await this.router.navigateByUrl('/onboarding/coach/completado');
    } catch (error) { this.error = apiError(error); }
    finally {
      this.busy = false;
      this.cdr.markForCheck();
    }
  }
  /** "Omitir" must not erase a presentation the coach already saved. */
  private presentacionGuardada(): string | null {
    const saved = this.profiles.profile();
    return saved?.role === 'COACH' ? saved.presentacion : null;
  }
  protected readonly form = new FormGroup({
    presentacion: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(500)],
    }),
  });

  /**
   * Estados de maqueta (`?estado=`): `con-texto` precarga la presentación del
   * Figma y `guardando` la precarga y muestra el botón en curso de guardado.
   */
  private readonly route = inject(ActivatedRoute);
  protected readonly estado$ = this.route.queryParamMap.pipe(
    map((params) => params.get('estado')),
    tap((estado) => this.aplicarEstado(estado)),
  );

  private aplicarEstado(estado: string | null): void {
    if (!this.session.demo()) return;
    this.form.reset();
    if (estado === 'con-texto' || estado === 'guardando') {
      this.form.patchValue({
        presentacion:
          'Entrenador de maratones ICPC. Trabajo con grafos, programación dinámica y simulacros semanales.',
      });
    }
  }
}
