import { DOCUMENT } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Session } from '../../core/session';
import { AppHeader } from '../../shared/app-header/app-header';
import { SiteFooter } from '../../shared/site-footer/site-footer';

/** The one layout of every private page: the shared header on top and the routed page below it. */
@Component({
  selector: 'app-private-layout',
  imports: [AppHeader, RouterOutlet, SiteFooter],
  templateUrl: './private-layout.html',
  host: { class: 'flex min-h-dvh flex-col bg-kl-bg' },
})
export class PrivateLayout {
  private readonly document = inject(DOCUMENT);
  private readonly session = inject(Session);
  protected readonly coach = computed(() => (this.session.demo() ?? this.session.account()?.role) === 'COACH');

  /** Moves focus to the page's main landmark, which differs per page. */
  protected skipToContent(event: Event): void {
    event.preventDefault();
    const main = this.document.querySelector<HTMLElement>('main');
    if (!main) return;
    if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
    main.focus();
    main.scrollIntoView({ block: 'start' });
  }
}
