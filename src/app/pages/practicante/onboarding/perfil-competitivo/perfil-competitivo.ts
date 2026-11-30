import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatToolbarModule } from '@angular/material/toolbar';
import { map, tap } from 'rxjs';
import { OnboardingDrafts } from '../../../../core/onboarding-drafts';
import { Session } from '../../../../core/session';
import { SiteFooter } from '../../../../shared/site-footer/site-footer';

@Component({
  selector: 'app-onboarding-perfil-competitivo',
  imports: [
    SiteFooter,
    AsyncPipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatCardModule,
    MatChipsModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    MatToolbarModule,
  ],
  templateUrl: './perfil-competitivo.html',
  styleUrl: './perfil-competitivo.css',
})
export class OnboardingPerfilCompetitivo {
  protected readonly session = inject(Session);
  private readonly drafts = inject(OnboardingDrafts);
  constructor() {
    if (!this.session.demo()) {
      // The draft is written on every change, so Atrás, browser back and a refresh keep the answers.
      this.form.patchValue(this.drafts.competitive);
      this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.guardarBorrador());
    }
  }
  protected continuar(): void { if (!this.session.demo()) this.guardarBorrador(); }
  private guardarBorrador(): void {
    const { nivel, experiencia, franja, dias, objetivo } = this.form.getRawValue();
    this.drafts.competitive = { nivel, experiencia, franja, dias, objetivo };
  }
  protected readonly niveles = [
    {
      value: 'PRINCIPIANTE',
      titulo: 'Principiante',
      descripcion: 'Estoy empezando en programación competitiva',
      icono: 'images/onboarding/level-1-24.svg',
    },
    {
      value: 'INTERMEDIO',
      titulo: 'Intermedio',
      descripcion: 'Resuelvo problemas medios con regularidad',
      icono: 'images/onboarding/level-2-24.svg',
    },
    {
      value: 'AVANZADO',
      titulo: 'Avanzado',
      descripcion: 'Participo en competencias y resuelvo problemas difíciles',
      icono: 'images/onboarding/level-3-24.svg',
    },
  ];
  protected readonly franjas = ['Mañana', 'Tarde', 'Noche'];
  protected readonly dias = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  protected readonly objetivos = [
    'Clasificar a competencias',
    'Mejorar mi nivel',
    'Prepararme para entrevistas',
    'Aprender por diversión',
  ];

  protected readonly form = new FormGroup({
    nivel: new FormControl<string | null>(null, [Validators.required]),
    experiencia: new FormControl<number | null>(null, [Validators.min(0), Validators.max(600)]),
    franja: new FormControl<string | null>(null),
    dias: new FormControl<string[]>([], { nonNullable: true }),
    objetivo: new FormControl<string | null>(null),
  });

  /**
   * Estados de maqueta (`?estado=`): `completo` precarga todos los valores del
   * Figma y `nivel-sin-seleccionar` los precarga sin nivel y lo marca como tocado.
   */
  private readonly route = inject(ActivatedRoute);
  protected readonly estado$ = this.route.queryParamMap.pipe(
    map((params) => params.get('estado')),
    tap((estado) => this.aplicarEstado(estado)),
  );

  private aplicarEstado(estado: string | null): void {
    if (!this.session.demo()) return;
    this.form.reset();
    if (estado === 'completo' || estado === 'nivel-sin-seleccionar') {
      this.form.patchValue({
        nivel: estado === 'completo' ? 'INTERMEDIO' : null,
        experiencia: 12,
        franja: 'Noche',
        dias: ['Mié', 'Vie'],
        objetivo: 'Clasificar a competencias',
      });
    }
    if (estado === 'nivel-sin-seleccionar') {
      this.form.controls.nivel.markAsTouched();
    }
  }
}
