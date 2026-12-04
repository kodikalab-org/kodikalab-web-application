import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Component } from '@angular/core';
import { Session } from '../../core/session';
import { PrivateLayout } from './private-layout';

@Component({ template: '<main><h1>Pagina</h1></main>' })
class PageStub {}

describe('PrivateLayout', () => {
  afterEach(() => TestBed.inject(Session).logout());

  async function render() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '', component: PrivateLayout, children: [{ path: 'x', component: PageStub }] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(Session).demo.set('COACH');
    const harness = await RouterTestingHarness.create('/x');
    return harness.routeNativeElement!;
  }

  it('renders one shared header above the routed page', async () => {
    const root = await render();
    expect(root.querySelectorAll('header')).toHaveLength(1);
    expect(root.querySelector('app-header + router-outlet')).not.toBeNull();
    expect(root.querySelector('main h1')?.textContent).toBe('Pagina');
  });

  it('closes every page with the one footer, in a full-height column that pushes it to the bottom', async () => {
    const root = await render();
    expect(root.querySelectorAll('footer')).toHaveLength(1);
    expect(root.lastElementChild?.tagName).toBe('APP-SITE-FOOTER');
    expect(Array.from(root.classList)).toEqual(expect.arrayContaining(['flex', 'min-h-dvh', 'flex-col']));
    expect(root.querySelector('footer')?.textContent).toContain('Seguimiento');
  });

  it('keeps the header band full width, without a boxed toolbar inside it', async () => {
    const root = await render();
    expect(root.querySelector('header mat-toolbar')?.className).toContain('[--mat-toolbar-container-background-color:transparent]');
  });
});
