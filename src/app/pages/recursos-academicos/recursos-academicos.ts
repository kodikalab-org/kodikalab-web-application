import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { DIFICULTADES, KnowledgeApi, ResourceHit, etiquetaDificultad, knowledgeError } from '../../core/knowledge-api';
import { Session } from '../../core/session';
import { Icon } from '../../shared/icon/icon';
import { Loader } from '../../shared/loader/loader';
import { plural } from '../../shared/plural';
import { KlTableStyles } from '../../shared/table/table-styles';
import { RecursosCoach } from './recursos-coach';
import { TEMAS_SUGERIDOS } from './temas';

/** Recursos académicos: búsqueda en el catálogo para todos los roles; el coach además sube y gestiona sus PDF. */
@Component({
  selector: 'app-recursos-academicos',
  imports: [FormsModule, Icon, KlTableStyles, Loader, RouterLink, MatButtonModule, RecursosCoach],
  templateUrl: './recursos-academicos.html',
  styleUrl: './recursos-academicos.css',
})
export class RecursosAcademicos {
  private readonly api = inject(KnowledgeApi);
  private readonly session = inject(Session);

  protected readonly coach = computed(() => (this.session.demo() ?? this.session.account()?.role) === 'COACH');
  protected readonly dificultades = DIFICULTADES;
  protected readonly temas = TEMAS_SUGERIDOS;
  protected readonly etiquetaDificultad = etiquetaDificultad;
  protected readonly plural = plural;
  protected readonly columnas = '40px minmax(0, 2.2fr) minmax(0, 1.3fr) 110px 70px';

  protected texto = '';
  protected tema = '';
  protected dificultad = '';

  protected readonly resultados = signal<ResourceHit[]>([]);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly buscado = signal(false);
  private pedido = 0;

  constructor() {
    this.buscar();
  }

  protected buscar(): void {
    const actual = ++this.pedido;
    this.cargando.set(true);
    this.error.set(null);
    this.api.search({ query: this.texto, topic: this.tema, difficulty: this.dificultad }).subscribe({
      next: (hits) => {
        if (actual !== this.pedido) return;
        this.resultados.set(hits);
        this.buscado.set(true);
        this.cargando.set(false);
      },
      error: (fallo: unknown) => {
        if (actual !== this.pedido) return;
        this.resultados.set([]);
        this.error.set(knowledgeError(fallo).message);
        this.cargando.set(false);
      },
    });
  }

  protected limpiar(): void {
    this.texto = '';
    this.tema = '';
    this.dificultad = '';
    this.buscar();
  }

  protected get filtrado(): boolean {
    return !!(this.texto.trim() || this.tema.trim() || this.dificultad);
  }
}
