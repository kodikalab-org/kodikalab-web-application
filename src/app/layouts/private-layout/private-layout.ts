import { DOCUMENT } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppHeader } from '../../shared/app-header/app-header';

/** The one layout of every private page: the shared header on top and the routed page below it. */
@Component({
  selector: 'app-private-layout',
  imports: [AppHeader, RouterOutlet],
  templateUrl: './private-layout.html',
  host: { class: 'block' },
})
export class PrivateLayout {
  private readonly document = inject(DOCUMENT);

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
