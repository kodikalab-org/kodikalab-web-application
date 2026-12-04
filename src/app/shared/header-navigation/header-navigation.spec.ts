import { TestBed } from '@angular/core/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { Router, provideRouter } from '@angular/router';
import { HeaderNavigation } from './header-navigation';

describe('HeaderNavigation', () => {
  async function render(coach: boolean) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HeaderNavigation);
    fixture.componentRef.setInput('coach', coach);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the five header links inline and no sidebar toggle', async () => {
    const root = await render(false);
    const links = Array.from(root.querySelectorAll('nav a')).map((a) => a.textContent?.trim());
    expect(links).toEqual(['Inicio', 'Problemas', 'Concursos', 'Grupos', 'Recursos']);
    expect(root.querySelector('nav button')).toBeNull();
    expect(root.querySelector('[aria-controls="app-sidebar"]')).toBeNull();
    expect(root.textContent).not.toContain('☰');
  });

  it('shows the same five labels for the coach, each with a real route', async () => {
    const root = await render(true);
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('nav a'));
    expect(links.map((a) => a.textContent?.trim())).toEqual(['Inicio', 'Problemas', 'Concursos', 'Grupos', 'Recursos']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/coach/inicio', '/coach/problemas-asignados', '/coach/concursos', '/grupos', '/recursos',
    ]);
  });

  it('points the practitioner links to their pages instead of dashboard fragments', async () => {
    const root = await render(false);
    const hrefs = Array.from(root.querySelectorAll('nav a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/inicio', '/practicante/problemas-asignados', '/concursos', '/grupos', '/recursos']);
  });

  it('keeps Problemas and Concursos active on their sub-routes but Inicio only on its own URL', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(HeaderNavigation);
    await router.navigateByUrl('/concursos/3/5');
    await fixture.whenStable();
    fixture.detectChanges();
    const active = (label: string) =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('nav a')).find((a) => a.textContent?.trim() === label)!.classList.contains('text-kl-accent-text');
    expect(active('Concursos')).toBe(true);
    expect(active('Problemas')).toBe(false);
    await router.navigateByUrl('/inicio/otra');
    fixture.detectChanges();
    expect(active('Inicio')).toBe(false);
    await router.navigateByUrl('/inicio');
    fixture.detectChanges();
    expect(active('Inicio')).toBe(true);
  });

  describe('drawer (below the xl breakpoint)', () => {
    async function openDrawer(coach: boolean, url = '/') {
      TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
      const fixture = TestBed.createComponent(HeaderNavigation);
      fixture.componentRef.setInput('coach', coach);
      const router = TestBed.inject(Router);
      await router.navigateByUrl(url);
      await fixture.whenStable();
      document.body.append(fixture.nativeElement);
      const root = fixture.nativeElement as HTMLElement;
      const trigger = root.querySelector<HTMLButtonElement>('button[aria-label="Abrir menú de navegación"]')!;
      const overlay = TestBed.inject(OverlayContainer).getContainerElement();
      const open = async () => {
        trigger.focus();
        trigger.click();
        fixture.detectChanges();
        await fixture.whenStable();
      };
      await open();
      const drawer = () => overlay.querySelector<HTMLElement>('app-nav-drawer');
      return { fixture, root, trigger, overlay, drawer, router, open };
    }
    const closed = (drawer: () => HTMLElement | null) => vi.waitFor(() => expect(drawer()).toBeNull());

    afterEach(() => {
      TestBed.inject(OverlayContainer).ngOnDestroy();
      document.querySelectorAll('app-header-navigation, [ng-version]').forEach((node) => node.remove());
    });

    it('offers an icon button that is hidden from xl up, outside the inline nav', async () => {
      const { root, trigger } = await openDrawer(false);
      expect(trigger.classList.contains('xl:hidden')).toBe(true);
      expect(trigger.closest('nav')).toBeNull();
      expect(root.querySelector('nav')!.className).toContain('xl:flex');
      expect(root.querySelector('nav')!.className).toContain('hidden');
    });

    it('opens a modal dialog over a backdrop, with the brand, a close button and the copyright', async () => {
      const { overlay, drawer } = await openDrawer(false);
      const dialog = overlay.querySelector('[role="dialog"]')!;
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      expect(dialog.getAttribute('aria-label')).toBe('Menú de navegación');
      expect(overlay.querySelector('.kl-drawer-backdrop')).not.toBeNull();
      expect(drawer()!.querySelector('header')?.textContent).toContain('Kodikalab');
      expect(drawer()!.querySelector('button[aria-label="Cerrar menú"]')).not.toBeNull();
      expect(drawer()!.querySelector('footer')?.textContent).toContain('© 2026 Kodikalab');
    });

    it('lists the five header links with real routes and the account and assistant links below', async () => {
      const { drawer } = await openDrawer(true);
      const links = (selector: string) => Array.from(drawer()!.querySelectorAll<HTMLAnchorElement>(selector));
      expect(links('nav a').map((a) => a.textContent?.trim())).toEqual(['Inicio', 'Problemas', 'Concursos', 'Grupos', 'Recursos']);
      expect(links('nav a').map((a) => a.getAttribute('href'))).toEqual([
        '/coach/inicio', '/coach/problemas-asignados', '/coach/concursos', '/grupos', '/recursos',
      ]);
      expect(links('footer a').map((a) => a.getAttribute('href'))).toEqual(['/coach/perfil', '/coach/perfil/editar', '/coach/asistente']);
    });

    it('marks the current page', async () => {
      const { drawer, fixture } = await openDrawer(false, '/concursos/3/5');
      fixture.detectChanges();
      const current = Array.from(drawer()!.querySelectorAll('nav a[aria-current="page"]'));
      expect(current.map((a) => a.textContent?.trim())).toEqual(['Concursos']);
    });

    it('closes with the close button and returns the focus to the hamburger', async () => {
      const { drawer, trigger, overlay } = await openDrawer(false);
      // The focus moves into the modal dialog, which traps it.
      await vi.waitFor(() => expect(overlay.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true));
      drawer()!.querySelector<HTMLButtonElement>('button[aria-label="Cerrar menú"]')!.click();
      await closed(drawer);
      expect(document.activeElement).toBe(trigger);
    });

    it('closes with Escape and with a click on the backdrop', async () => {
      const { drawer, overlay, open } = await openDrawer(false);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
      await closed(drawer);
      await open();
      overlay.querySelector<HTMLElement>('.kl-drawer-backdrop')!.click();
      await closed(drawer);
    });

    it('closes when the app navigates', async () => {
      const { drawer, router } = await openDrawer(false);
      await router.navigateByUrl('/grupos');
      await closed(drawer);
    });

    it('closes when the current page is chosen again', async () => {
      const { drawer } = await openDrawer(false, '/recursos');
      drawer()!.querySelector<HTMLAnchorElement>('nav a[href="/recursos"]')!.click();
      await closed(drawer);
    });

    it('locks the page scroll while it is open', async () => {
      const root = document.documentElement;
      Object.defineProperty(root, 'scrollHeight', { value: 5000, configurable: true });
      try {
        const { drawer } = await openDrawer(false);
        expect(root.classList.contains('cdk-global-scrollblock')).toBe(true);
        drawer()!.querySelector<HTMLButtonElement>('button[aria-label="Cerrar menú"]')!.click();
        await closed(drawer);
        expect(root.classList.contains('cdk-global-scrollblock')).toBe(false);
      } finally {
        delete (root as unknown as Record<string, unknown>)['scrollHeight'];
      }
    });
  });
});
