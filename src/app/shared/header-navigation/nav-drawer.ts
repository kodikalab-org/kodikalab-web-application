import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';
import { HEADER_LINK_COUNT, NavLink, navigationFor } from '../../core/navigation';
import { Icon } from '../icon/icon';

export interface NavDrawerData {
  coach: boolean;
}

/** Exit transition of the drawer; the same length as the `.kl-drawer--closing` rules in the global styles. */
const EXIT_MS = 180;

/**
 * The navigation below the `xl` breakpoint: a side drawer over a dimmed backdrop. The CDK dialog that opens it
 * provides the modal semantics, the focus trap, Escape, the backdrop close, the focus return and the scroll lock.
 */
@Component({
  selector: 'app-nav-drawer',
  imports: [RouterLink, RouterLinkActive, Icon],
  host: {
    class:
      'flex h-full w-full flex-col border-0 border-r border-solid border-kl-border-strong bg-linear-to-b from-[var(--kl-card-via)] to-[var(--kl-chrome)] bg-kl-surface font-body text-kl-text shadow-[24px_0_64px_#000000b3] pl-[env(safe-area-inset-left,0px)]',
  },
  template: `
    <header
      class="flex shrink-0 items-center justify-between gap-3 border-0 border-b border-solid border-kl-border-strong px-5 pt-[calc(env(safe-area-inset-top,0px)+14px)] pb-3.5"
    >
      <a [routerLink]="home" (click)="close()" class="flex items-center gap-2.5 rounded-lg font-display text-xl font-medium">
        <img src="/images/dashboard/0-imgIcon1.svg" width="36" height="36" alt="" />Kodikalab
      </a>
      <button
        type="button"
        class="grid size-11 shrink-0 cursor-pointer touch-manipulation place-items-center rounded-full border-0 bg-transparent text-kl-body active:bg-white/10"
        aria-label="Cerrar menú"
        (click)="close()"
      >
        <app-icon name="close" [size]="22" />
      </button>
    </header>
    <nav aria-label="Menú principal" class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain px-3 py-4">
      @for (link of links; track link.label) {
        <a
          [routerLink]="link.path"
          routerLinkActive="bg-kl-accent/20 text-kl-text! before:opacity-100"
          [routerLinkActiveOptions]="{ paths: link.exact ? 'exact' : 'subset', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }"
          ariaCurrentWhenActive="page"
          (click)="close()"
          class="relative flex min-h-13 touch-manipulation items-center rounded-xl px-4 font-display text-[21px] font-semibold text-kl-soft select-none before:absolute before:inset-y-3 before:left-0 before:w-1 before:rounded-full before:bg-kl-violet before:opacity-0 active:bg-white/8"
          >{{ link.label }}</a
        >
      }
    </nav>
    <footer
      class="flex shrink-0 flex-col gap-1 border-0 border-t border-solid border-kl-border-strong px-3 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+14px)]"
    >
      @for (link of accountLinks; track link.label) {
        <a
          [routerLink]="link.path"
          routerLinkActive="text-kl-accent-text!"
          [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' }"
          ariaCurrentWhenActive="page"
          (click)="close()"
          class="flex min-h-11 touch-manipulation items-center rounded-xl px-4 text-[15px] text-kl-body select-none active:bg-white/8"
          >{{ link.label }}</a
        >
      }
      <p class="mt-2 mb-0 px-4 text-xs leading-5 text-kl-faint">© 2026 Kodikalab · GPC UPC</p>
    </footer>
  `,
})
export class NavDrawer {
  private readonly ref = inject<DialogRef<unknown, NavDrawer>>(DialogRef);
  private readonly data = inject<NavDrawerData>(DIALOG_DATA);
  private readonly view = inject(DOCUMENT).defaultView;
  private closing = false;

  protected readonly home = this.data.coach ? '/coach/inicio' : '/inicio';
  protected readonly links = navigationFor(this.data.coach).slice(0, HEADER_LINK_COUNT);
  protected readonly accountLinks: NavLink[] = [
    ...navigationFor(this.data.coach).slice(HEADER_LINK_COUNT),
    { label: 'Asistente', path: this.data.coach ? '/coach/asistente' : '/asistente' },
  ];

  constructor() {
    this.ref.keydownEvents.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event.key === 'Escape' || event.keyCode === 27) {
        event.preventDefault();
        this.close();
      }
    });
    this.ref.backdropClick.pipe(takeUntilDestroyed()).subscribe(() => this.close());
    inject(Router)
      .events.pipe(filter((event) => event instanceof NavigationStart), takeUntilDestroyed())
      .subscribe(() => this.close());
    // From `xl` up the links are inline again, so the drawer has nothing left to offer.
    inject(BreakpointObserver)
      .observe('(min-width: 1280px)')
      .pipe(filter((state) => state.matches), takeUntilDestroyed())
      .subscribe(() => this.close());
  }

  /** Plays the exit transition and closes. Reduced motion skips the wait. */
  protected close(): void {
    if (this.closing) return;
    this.closing = true;
    if (this.view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.ref.close();
      return;
    }
    this.ref.overlayRef.addPanelClass('kl-drawer--closing');
    this.ref.overlayRef.backdropElement?.classList.add('kl-drawer--closing');
    setTimeout(() => this.ref.close(), EXIT_MS);
  }
}
