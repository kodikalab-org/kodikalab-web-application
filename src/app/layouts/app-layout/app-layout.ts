import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/** Content frame of the problem screens (backdrop); header and footer come from the private layout. */
@Component({
  selector: 'app-app-layout',
  imports: [RouterOutlet],
  templateUrl: './app-layout.html',
  styleUrl: './app-layout.css',
  host: { class: 'block' },
})
export class AppLayout {}
