import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/** Content frame of the contest pages: Kodikalab backdrop; header and footer come from the private layout. */
@Component({
  selector: 'app-concursos-shell',
  imports: [RouterOutlet],
  template: `<div class="kl-page-bg relative isolate flex flex-1 flex-col overflow-clip bg-kl-bg font-body text-kl-text">
    <main class="flex flex-1 flex-col"><router-outlet /></main>
  </div>`,
  host: { class: 'block' },
})
export class ConcursosShell {}
