import { RenderMode } from '@angular/ssr';
import { accessGuard } from './core/access-guard';
import { privateRoutes, routes } from './app.routes';
import { serverRoutes } from './app.routes.server';

/** First server route that matches, the way Angular SSR resolves them (`a/**` also matches `a`). */
function renderModeFor(path: string): RenderMode | undefined {
  const match = serverRoutes.find((route) =>
    route.path === '**' || route.path === path || (route.path.endsWith('/**') && (path === route.path.slice(0, -3) || path.startsWith(route.path.slice(0, -2)))));
  return match?.renderMode;
}

describe('Server routes', () => {
  it('renders every guarded page in the browser: the guard always redirects on the server', () => {
    const guarded = [...routes, ...privateRoutes].filter((route) => route.canActivate?.includes(accessGuard));
    expect(guarded.length).toBeGreaterThan(10);
    for (const route of guarded) {
      expect(renderModeFor(route.path ?? ''), `/${route.path}`).toBe(RenderMode.Client);
    }
  });

  it('keeps explicit entries for progreso, recursos and asistente', () => {
    for (const path of ['progreso', 'recursos', 'asistente', 'progreso/equipos']) {
      expect(renderModeFor(path), path).toBe(RenderMode.Client);
    }
  });

  it('still prerenders the public pages', () => {
    for (const path of ['', 'login', 'registro']) expect(renderModeFor(path), path).toBe(RenderMode.Prerender);
  });
});
