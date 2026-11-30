import { Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Session } from '../../core/session';
import { SiteFooter } from '../../shared/site-footer/site-footer';

/** Content frame of the problem screens (backdrop and footer); the header comes from the private layout. */
@Component({
  selector: 'app-app-layout',
  imports: [RouterOutlet, SiteFooter],
  templateUrl: './app-layout.html',
  styleUrl: './app-layout.css',
  host: { class: 'block' },
})
export class AppLayout {
  private readonly session = inject(Session);
  protected readonly coach = computed(() => (this.session.demo() ?? this.session.account()?.role) === 'COACH');
}
