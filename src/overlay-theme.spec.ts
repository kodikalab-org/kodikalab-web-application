/// <reference types="node" />
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles.css', 'utf8');

/** CDK overlays live outside every page: without these system tokens Material paints them with no surface at all. */
describe('Overlay theme', () => {
  it.each([
    ['menu and autocomplete', 'surface-container'],
    ['datepicker', 'surface-container-high'],
    ['tooltip and snack bar', 'inverse-surface'],
    ['tooltip and snack bar text', 'inverse-on-surface'],
    ['menu divider', 'surface-variant'],
    ['floating shadow', 'level2'],
  ])('gives the %s a value (--mat-sys-%s)', (_, token) => {
    const value = new RegExp(`--mat-sys-${token}:\\s*([^;]+);`).exec(css)?.[1].trim();
    expect(value).toBeDefined();
    expect(value).not.toMatch(/^(none|transparent)$/);
  });
});
