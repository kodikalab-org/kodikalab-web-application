import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationError, NavigationStart, Router } from '@angular/router';

export const RELOAD_KEY = 'kodikalab.chunk-reload';
/** A second failure of the same address inside this window means reloading did not help. */
const RELOAD_WINDOW_MS = 60_000;
const CHUNK_ERROR = /dynamically imported module|importing a module script failed|loading chunk \S+ failed|ChunkLoadError/i;

/** True when a lazy screen could not be downloaded, typically because a new deploy replaced its files. */
export function isChunkLoadError(error: unknown): boolean {
  const failure = error as { name?: unknown; message?: unknown } | null;
  return CHUNK_ERROR.test(`${failure?.name ?? ''} ${failure?.message ?? ''}`);
}

@Injectable({ providedIn: 'root' })
export class ScreenRecovery {
  private readonly document = inject(DOCUMENT);
  /** Address of the screen that could not be opened, until the user goes somewhere else. */
  readonly failed = signal<string | null>(null);

  constructor() {
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationStart) this.failed.set(null);
    });
  }

  handle(url: string, error: unknown): void {
    if (isChunkLoadError(error) && this.rememberReload(url)) this.load(url);
    else this.failed.set(url);
  }

  /** Full page load of an address of the application: it brings the current deploy. */
  load(url: string): void {
    this.document.defaultView?.location.assign(url);
  }

  /** False when this address was just reloaded, or when that cannot be remembered: both would loop. */
  private rememberReload(url: string): boolean {
    try {
      const storage = this.document.defaultView!.sessionStorage;
      const last = JSON.parse(storage.getItem(RELOAD_KEY) ?? 'null') as { url?: string; at?: number } | null;
      if (last?.url === url && Date.now() - (last.at ?? 0) < RELOAD_WINDOW_MS) return false;
      storage.setItem(RELOAD_KEY, JSON.stringify({ url, at: Date.now() }));
      return true;
    } catch {
      return false;
    }
  }
}

export function handleNavigationError(event: NavigationError): void {
  inject(ScreenRecovery).handle(event.url, event.error);
}
