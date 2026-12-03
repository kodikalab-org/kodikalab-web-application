import { Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { ViewportScroller } from '@angular/common';
import { Router, RouterOutlet } from '@angular/router';
import { Session } from './core/session';
import { ScreenRecovery } from './core/screen-recovery';
import { AgentPanel } from './shared/agent-panel/agent-panel';

const PRERENDERED = /^\/(login|registro)?([?#]|$)/;

@Component({
  imports: [AgentPanel, RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  private readonly session = inject(Session);
  protected readonly router = inject(Router);
  private readonly viewportScroller = inject(ViewportScroller);
  /** True while the router is resolving a screen, including its lazy chunk. */
  protected readonly navigating = computed(() => this.router.currentNavigation() !== null);
  protected readonly recovery = inject(ScreenRecovery);
  /**
   * True while the first screen is still being resolved (session, profile and its chunk): a neutral loading screen
   * instead of a blank page. The prerendered pages keep the markup they arrived with.
   */
  protected readonly booting = computed(() => {
    const navigation = this.router.currentNavigation();
    return navigation !== null && !this.router.navigated &&
      !PRERENDERED.test(navigation.initialUrl.toString());
  });
  constructor() {
    this.viewportScroller.setOffset([0, 96]);
    afterNextRender(() => this.session.restore());
  }
  protected readonly title = signal('kodikalab_application');
}
