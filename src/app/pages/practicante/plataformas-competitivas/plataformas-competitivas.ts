import { Icon } from '../../../shared/icon/icon';
import { AsyncPipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { map } from 'rxjs';
import { SiteFooter } from '../../../shared/site-footer/site-footer';

@Component({
  selector: 'app-plataformas-competitivas',
  imports: [Icon, SiteFooter, AsyncPipe, RouterLink, MatButtonModule],
  templateUrl: './plataformas-competitivas.html',
  styleUrl: './plataformas-competitivas.css',
})
export class PlataformasCompetitivas {
  protected readonly plataformas = [
    {
      nombre: 'Codeforces',
      usuario: 'camila_rc',
      pendiente: true,
    },
  ];

  /** Estado de maqueta (`?estado=confirmada`): Codeforces validó el identificador. */
  protected readonly estado$ = inject(ActivatedRoute).queryParamMap.pipe(
    map((params) => params.get('estado')),
  );
}
