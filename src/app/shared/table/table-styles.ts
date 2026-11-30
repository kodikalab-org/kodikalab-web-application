import { Component, ViewEncapsulation } from '@angular/core';

/**
 * Carga los estilos compartidos de tabla (`.kl-table`, `.kl-rows`, `.kl-row-link`…) en la ruta que la usa.
 * Se incluye una vez por página con `<kl-table-styles />`; no renderiza nada.
 */
@Component({
  selector: 'kl-table-styles',
  template: '',
  styleUrl: './table.css',
  encapsulation: ViewEncapsulation.None,
  host: { hidden: '' },
})
export class KlTableStyles {}
