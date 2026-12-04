/// <reference types="node" />
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(`src/${path}`, 'utf8');

/** Structural guards for defects that only show on a narrow screen; jsdom cannot lay the pages out. */
describe('Narrow screens', () => {
  it.each([
    'app/pages/coach/concursos/concursos-lista/concursos-lista.html',
    'app/pages/concursos/concursos-lista/concursos-lista.html',
  ])('stacks the contest table into labelled cards (%s)', (path) => {
    const html = read(path);
    expect(html).toContain('kl-table--stack');
    expect(html).toContain('data-label="Inicio"');
    expect(html).not.toMatch(/\smin-w-\[\d+px\]/);
  });

  it('gives the status of a group contest its own line instead of the narrow leading column', () => {
    expect(read('app/pages/grupos/grupo-detalle/grupo-concursos.ts')).toContain('kl-rows kl-rows--stack');
    expect(read('app/shared/table/table.css')).toContain('.kl-rows--stack .kl-row');
  });

  it.each([
    ['app/pages/coach/asignar-problema/asignar-problema.html', 'grid grid-cols-1 items-start'],
    ['app/pages/practicante/problemas-asignados/components/problema-elegido/problema-elegido.html', 'grid grid-cols-1 items-start'],
  ])('lets the single column shrink to the screen (%s)', (path, classes) => {
    expect(read(path)).toContain(classes);
  });

  it('keeps the competition selector wide enough to read', () => {
    expect(read('app/pages/competencias/results-live.ts')).toContain('flex-1 basis-56 flex-col');
  });

  it('shrinks the floating assistant to a round button that keeps its name', () => {
    const html = read('app/shared/agent-panel/agent-panel.html');
    expect(html).toContain('max-sm:rounded-full');
    expect(html).toContain('<span class="max-sm:sr-only">Asistente</span>');
  });

  it('raises a page with an open modal above the header and the floating assistant', () => {
    expect(read('styles.css')).toContain("app-private-layout:has([aria-modal='true']) > router-outlet + *");
  });

  it('hides the floating assistant while a field is being filled in, and leaves room for it under the footer', () => {
    expect(read('styles.css')).toMatch(/body:has\(main :is\([^{]+:focus\) \[data-testid='agent-toggle'\]/);
    expect(read('app/layouts/private-layout/private-layout.html')).toContain('[&_footer]:pb-24');
  });
});
