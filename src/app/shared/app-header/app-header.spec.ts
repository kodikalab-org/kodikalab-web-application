import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { Session } from '../../core/session';
import { AppHeader } from './app-header';
import { HeaderContext } from './header-context';

@Component({ template: '' })
class PageStub {}

describe('AppHeader', () => {
  async function render(role: 'PRACTICANTE' | 'COACH', url = '/') {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: PageStub }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    TestBed.inject(Session).demo.set(role);
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(AppHeader);
    await fixture.whenStable();
    return { fixture, root: fixture.nativeElement as HTMLElement };
  }

  afterEach(() => TestBed.inject(Session).logout());

  it('omits the notifications and dark-mode icons', async () => {
    const { root } = await render('PRACTICANTE');
    expect(root.querySelector('img[alt="Notificaciones pendientes"]')).toBeNull();
    expect(root.querySelector('img[alt="Tema oscuro"]')).toBeNull();
  });

  it('renders the user menu', async () => {
    const { root } = await render('PRACTICANTE');
    expect(root.querySelector('app-user-menu')).not.toBeNull();
    expect(root.querySelector('[aria-label="Abrir menú de usuario"]')).not.toBeNull();
  });

  it('takes the coach navigation and home from the session, not from an input', async () => {
    const { root } = await render('COACH');
    expect(root.querySelector('a[aria-label="Kodikalab, inicio"]')?.getAttribute('href')).toBe('/coach/inicio');
    const hrefs = Array.from(root.querySelectorAll('nav a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/coach/inicio', '/coach/problemas-asignados', '/coach/concursos', '/grupos', '/recursos']);
  });

  it('takes the practitioner navigation and home from the session', async () => {
    const { root } = await render('PRACTICANTE');
    expect(root.querySelector('a[aria-label="Kodikalab, inicio"]')?.getAttribute('href')).toBe('/inicio');
    const hrefs = Array.from(root.querySelectorAll('nav a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/inicio', '/practicante/problemas-asignados', '/concursos', '/grupos', '/recursos']);
  });

  it('marks the link of the current route as active', async () => {
    const { fixture, root } = await render('PRACTICANTE', '/concursos/3/5');
    fixture.detectChanges();
    const current = Array.from(root.querySelectorAll('nav a[aria-current="page"]')).map((a) => a.textContent?.trim());
    expect(current).toEqual(['Concursos']);
  });

  it('shows the elevated state only after scrolling', async () => {
    const { fixture, root } = await render('PRACTICANTE');
    const header = root.querySelector('header')!;
    expect(header.getAttribute('data-scrolled')).toBe('false');
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    expect(header.getAttribute('data-scrolled')).toBe('true');
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('lists the page-specific sections provided through the header context', async () => {
    const { fixture } = await render('PRACTICANTE');
    TestBed.inject(HeaderContext).sections.set([{ label: 'Grupos', path: '/inicio', fragment: 'grupos' }]);
    fixture.detectChanges();
    expect(fixture.componentInstance['context'].sections()).toHaveLength(1);
  });
});
