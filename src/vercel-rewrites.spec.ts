/// <reference types="node" />
import { readFileSync } from 'node:fs';

interface Rewrite { source: string; destination: string }
const { rewrites } = JSON.parse(readFileSync('vercel.json', 'utf8')) as { rewrites: Rewrite[] };

/** Vercel serves existing files first; rewrites only decide what a path without a file gets (first match wins). */
const destinationOf = (path: string) =>
  rewrites.find((rewrite) => new RegExp(`^${rewrite.source}$`).test(path))?.destination ?? null;

describe('Vercel rewrites', () => {
  it('serves the neutral client shell, never the prerendered landing, on deep links', () => {
    for (const path of ['/grupos', '/grupos/3', '/concursos/1/10', '/coach/inicio', '/inicio', '/perfil/editar',
      '/recuperar-contrasena/codigo', '/no-existe']) {
      expect(destinationOf(path), path).toBe('/index.csr.html');
    }
  });

  it('serves the prerendered login and registration pages for their own paths', () => {
    expect(destinationOf('/login')).toBe('/login/index.html');
    expect(destinationOf('/registro')).toBe('/registro/index.html');
  });

  it('leaves a missing file unrewritten so it answers 404', () => {
    for (const path of ['/chunk-Old123.js', '/chunk--zoEuMgH.js', '/styles-ABC.css', '/images/agent/gone.webp',
      '/favicon.ico', '/assets/x.woff2']) {
      expect(destinationOf(path), path).toBeNull();
    }
  });
});
