import { Dialog } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { Component, Input, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { HEADER_LINK_COUNT, navigationFor } from '../../core/navigation';
import { NavDrawer, NavDrawerData } from './nav-drawer';

/**
 * Main header links. From the `xl` breakpoint up they are an inline nav; below it they collapse into an
 * icon button that opens the same links in a side drawer, so laptops and phones still reach every section.
 */
@Component({
  selector: 'app-header-navigation',
  imports: [RouterLink, RouterLinkActive, MatButtonModule],
  templateUrl: './header-navigation.html',
  styleUrl: './header-navigation.css',
  host: { class: 'inline-flex shrink-0 items-center' },
})
export class HeaderNavigation {
  @Input() coach = false;
  private readonly dialog = inject(Dialog);
  private readonly overlay = inject(Overlay);

  protected abrirMenu(): void {
    this.dialog.open<unknown, NavDrawerData, NavDrawer>(NavDrawer, {
      data: { coach: this.coach },
      ariaLabel: 'Menú de navegación',
      ariaModal: true,
      width: 'min(320px, 86vw)',
      height: '100dvh',
      maxHeight: '100dvh',
      panelClass: 'kl-drawer',
      backdropClass: 'kl-drawer-backdrop',
      positionStrategy: this.overlay.position().global().left('0').top('0'),
      scrollStrategy: this.overlay.scrollStrategies.block(),
      // The drawer closes itself so that Escape and the backdrop play the exit transition too.
      disableClose: true,
      closeOnNavigation: true,
    });
  }

  protected get enlaces() { return navigationFor(this.coach).slice(0, HEADER_LINK_COUNT); }
}
