import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withNavigationErrorHandler } from '@angular/router';
import { RELOAD_KEY, ScreenRecovery, handleNavigationError, isChunkLoadError } from './screen-recovery';

@Component({ template: '' })
class Blank {}

const chunkError = () => new TypeError('Failed to fetch dynamically imported module: https://x/chunk-1.js');

describe('Screen recovery', () => {
  let reload: ReturnType<typeof vi.fn<(url: string) => void>>;
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([
        { path: 'grupos', component: Blank },
        { path: 'viejo', loadComponent: () => Promise.reject(chunkError()) },
        { path: 'roto', loadComponent: () => Promise.reject(new Error('otro fallo')) },
      ], withNavigationErrorHandler(handleNavigationError))],
    });
    reload = vi.fn<(url: string) => void>();
    vi.spyOn(TestBed.inject(ScreenRecovery), 'load').mockImplementation(reload);
  });
  afterEach(() => sessionStorage.clear());

  const go = (url: string) => TestBed.inject(Router).navigateByUrl(url).catch(() => false);

  it('recognizes the chunk errors of every browser and nothing else', () => {
    for (const message of ['Failed to fetch dynamically imported module: a', 'error loading dynamically imported module: a',
      'Importing a module script failed.', 'Loading chunk 12 failed']) {
      expect(isChunkLoadError(new TypeError(message)), message).toBe(true);
    }
    expect(isChunkLoadError(new Error('Http failure'))).toBe(false);
  });

  it('reloads once on the target address when its chunk is gone', async () => {
    await go('/viejo?tab=2');
    expect(reload).toHaveBeenCalledExactlyOnceWith('/viejo?tab=2');
    expect(sessionStorage.getItem(RELOAD_KEY)).toContain('/viejo?tab=2');
  });

  it('does not reload again for the same address: it offers a manual retry instead', async () => {
    await go('/viejo');
    await go('/viejo');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(ScreenRecovery).failed()).toBe('/viejo');
  });

  it('never reloads for other navigation errors, and a later navigation clears the notice', async () => {
    await go('/roto');
    expect(reload).not.toHaveBeenCalled();
    expect(TestBed.inject(ScreenRecovery).failed()).toBe('/roto');
    await go('/grupos');
    expect(TestBed.inject(ScreenRecovery).failed()).toBeNull();
  });
});
