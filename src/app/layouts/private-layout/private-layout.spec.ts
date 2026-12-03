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

  it('renders one shared header above the routed page', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '', component: PrivateLayout, children: [{ path: 'x', component: PageStub }] }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(Session).demo.set('COACH');
    const harness = await RouterTestingHarness.create('/x');
    const root = harness.routeNativeElement!;
    expect(root.querySelectorAll('header')).toHaveLength(1);
    expect(root.querySelector('app-header + router-outlet')).not.toBeNull();
    expect(root.querySelector('main h1')?.textContent).toBe('Pagina');
  });
});
