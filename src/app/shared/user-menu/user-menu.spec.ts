import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { OverlayContainer } from '@angular/cdk/overlay';
import { Router, provideRouter } from '@angular/router';
import { Session } from '../../core/session';
import { UserMenu } from './user-menu';

@Component({ template: '' })
class LoginStub {}

describe('UserMenu', () => {
  async function open(role: 'PRACTICANTE' | 'COACH', real = false) {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'login', component: LoginStub }]), provideHttpClient(), provideHttpClientTesting()],
    });
    if (real) TestBed.inject(Session).account.set({ token: 't', role, expiresAt: Date.now() + 60_000, email: 'a@b.pe' } as never);
    else TestBed.inject(Session).demo.set(role);
    const fixture = TestBed.createComponent(UserMenu);
    fixture.componentRef.setInput('coach', role === 'COACH');
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[aria-label="Abrir menú de usuario"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    const items = Array.from(overlay.querySelectorAll('.mat-mdc-menu-item')).map((el) => el.textContent?.trim());
    return { fixture, overlay, items };
  }

  afterEach(() => {
    TestBed.inject(Session).account.set(null);
    TestBed.inject(Session).logout();
  });

  it.each(['PRACTICANTE', 'COACH'] as const)('lists only the profile pages and the sign-out for %s', async (role) => {
    const { overlay, items } = await open(role);
    const coach = role === 'COACH';
    expect(items.slice(0, 2)).toEqual(['Mi perfil', 'Editar perfil']);
    expect(items.at(-1)).toBe('Salir de la demo');
    expect(items).not.toContain('Asistente');
    expect(overlay.querySelector(`a[href="${coach ? '/coach/perfil' : '/perfil'}"]`)).not.toBeNull();
    expect(overlay.querySelector(`a[href="${coach ? '/coach/perfil/editar' : '/perfil/editar'}"]`)).not.toBeNull();
  });

  it.each(['PRACTICANTE', 'COACH'] as const)('shows exactly Mi perfil, Editar perfil and Cerrar sesión to a real %s', async (role) => {
    const { items } = await open(role, true);
    expect(items).toEqual(['Mi perfil', 'Editar perfil', 'Cerrar sesión']);
  });

  it('shows the account header with the role', async () => {
    const { overlay } = await open('PRACTICANTE');
    expect(overlay.querySelector('[role="note"]')?.textContent).toContain('Practicante');
  });

  it('closes the session and goes to the login page', async () => {
    const { fixture, overlay } = await open('PRACTICANTE');
    const logout = Array.from(overlay.querySelectorAll<HTMLButtonElement>('button.mat-mdc-menu-item'))
      .find((button) => button.textContent?.includes('Salir de la demo'))!;
    logout.click();
    await fixture.whenStable();
    expect(TestBed.inject(Session).demo()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
