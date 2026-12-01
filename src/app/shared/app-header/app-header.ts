import { DOCUMENT } from '@angular/common';
import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Session } from '../../core/session';
import { HEADER_LINK_COUNT, navigationFor } from '../../core/navigation';
import { HeaderNavigation } from '../header-navigation/header-navigation';
import { UserMenu } from '../user-menu/user-menu';
import { HeaderContext } from './header-context';

/** Scroll distance (px) after which the header shows its elevated state. */
const ELEVATION_THRESHOLD = 8;

/**
 * The single header of every private page. The role comes from the session (demo or real account),
 * never from a route flag, so a coach always gets the coach navigation.
 */
@Component({
  selector: 'app-header',
  imports: [
    RouterLink,
    RouterLinkActive,
    MatButtonModule,
    MatMenuModule,
    MatToolbarModule,
    MatTooltipModule,
    HeaderNavigation,
    UserMenu,
  ],
  templateUrl: './app-header.html',
  host: { class: 'contents' },
})
export class AppHeader {
  private readonly session = inject(Session);
  private readonly document = inject(DOCUMENT);
  protected readonly context = inject(HeaderContext);

  /** Whether the viewer is a coach, derived from the active session. */
  readonly coach = computed(() => (this.session.demo() ?? this.session.account()?.role) === 'COACH');
  protected readonly home = computed(() => (this.coach() ? '/coach/inicio' : '/inicio'));
  protected readonly pages = computed(() => navigationFor(this.coach()).slice(0, HEADER_LINK_COUNT));
  protected readonly scrolled = signal(false);

  // Material renders menus in the CDK overlay, outside this component's host.
  protected readonly menuClasses =
    'bg-kl-surface text-kl-text rounded-2xl border border-solid border-kl-border-strong shadow-[0_16px_48px_#00000099] max-w-[calc(100vw-24px)] [--mat-menu-container-color:var(--kl-surface)] [--mat-menu-item-label-text-size:14px] [--mat-menu-item-label-text-weight:400] [--mat-menu-item-hover-state-layer-color:var(--kl-accent)] [--mat-menu-item-focus-state-layer-color:var(--kl-accent)] [&_.mat-mdc-menu-item]:min-h-11 [&_.mat-mdc-menu-item]:text-kl-text [&_.mat-mdc-menu-item:hover]:bg-kl-accent/15 [&_.mat-mdc-menu-item:focus-visible]:bg-kl-accent/20';

  constructor() {
    this.session.restore();
    this.onScroll();
  }

  @HostListener('window:scroll')
  protected onScroll(): void {
    this.scrolled.set((this.document.defaultView?.scrollY ?? 0) > ELEVATION_THRESHOLD);
  }
}
