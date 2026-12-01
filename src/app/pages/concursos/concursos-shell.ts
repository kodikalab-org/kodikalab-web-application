import { Component, computed, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Session } from '../../core/session';
import { SiteFooter } from '../../shared/site-footer/site-footer';

/** Content frame of the contest pages: Kodikalab backdrop and footer; the header comes from the private layout. */
@Component({
  selector: 'app-concursos-shell',
  imports: [RouterOutlet, SiteFooter],
  template: `<div class="kl-page-bg relative isolate flex min-h-dvh flex-col overflow-clip bg-kl-bg font-body text-kl-text">
    <main class="flex flex-1 flex-col"><router-outlet /></main>
    <app-site-footer [audience]="coach() ? 'coach' : 'practicante'" />
  </div>`,
  host: { class: 'block' },
})
export class ConcursosShell {
  private readonly session = inject(Session);
  protected readonly coach = computed(() => (this.session.demo() ?? this.session.account()?.role) === 'COACH');
}
