import { Injectable, signal } from '@angular/core';
import type { NavLink } from '../../core/navigation';
import type { UserMenuLink } from '../user-menu/user-menu';

/**
 * Optional, page-specific additions to the shared header. A page sets them on init and clears them on
 * destroy; the header itself never depends on them.
 */
@Injectable({ providedIn: 'root' })
export class HeaderContext {
  /** In-page section jumps listed after the page links in the quick-jump menu (e.g. the dashboard). */
  readonly sections = signal<readonly NavLink[]>([]);
  /** Extra account-menu entries (e.g. the demo activity toggle). */
  readonly userExtras = signal<readonly UserMenuLink[]>([]);
  readonly userName = signal('');
  readonly userInitials = signal('');

  clear(): void {
    this.sections.set([]);
    this.userExtras.set([]);
    this.userName.set('');
    this.userInitials.set('');
  }
}
