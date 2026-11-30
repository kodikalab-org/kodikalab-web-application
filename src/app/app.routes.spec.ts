import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { privateRoutes, routes } from './app.routes';
import { Session } from './core/session';
import { API_URL } from './core/api';
import { AssignmentStore } from './pages/coach/asignar-problema/assignment-store';

describe('Group routes', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()] }));
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    TestBed.inject(Session).logout();
  });

  it('declares /grupos without a fixed role so both coaches and practitioners pass the guard', () => {
    const route = privateRoutes.find((item) => item.path === 'grupos');
    expect(route?.data?.['role']).toBeNull();
    expect(route?.canActivate?.length).toBe(1);
  });

  it('keeps the coach management pages restricted to coaches', () => {
    expect(privateRoutes.find((item) => item.path === 'coach/grupos')?.data?.['role']).toBe('COACH');
  });

  it('removed the static seguimiento route', () => {
    const hijos = privateRoutes.find((item) => item.path === 'coach/grupos')?.children ?? [];
    expect(hijos.map((item) => item.path)).not.toContain('seguimiento');
  });

  for (const role of ['PRACTICANTE', 'COACH'] as const) {
    it(`opens the group hub at /grupos/:id for ${role} without redirecting`, async () => {
      TestBed.inject(Session).startDemo(role);
      const harness = await RouterTestingHarness.create('/grupos/1?tab=integrantes');
      expect(TestBed.inject(Router).url).toBe('/grupos/1?tab=integrantes');
      expect(harness.routeNativeElement?.querySelector('h1')?.textContent?.trim()).toBeTruthy();
      expect(harness.routeNativeElement?.querySelector('nav[aria-label="Secciones del grupo"]')).not.toBeNull();
    });
  }

  for (const role of ['PRACTICANTE', 'COACH'] as const) {
    it(`opens /grupos and the tab query for ${role}`, async () => {
      TestBed.inject(Session).startDemo(role);
      const harness = await RouterTestingHarness.create('/grupos?tab=mis-grupos');
      expect(TestBed.inject(Router).url).toBe('/grupos?tab=mis-grupos');
      expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Grupos');
    });
  }
});

describe('rutas de asignación de problemas', () => {
  const rol = (path: string) => privateRoutes.find((r) => r.path === path)?.data?.['role'];

  it('las pantallas del coach exigen el rol COACH', () => {
    expect(rol('coach/asignar-problema')).toBe('COACH');
    expect(rol('coach/problemas-asignados')).toBe('COACH');
  });

  it('las pantallas del practicante exigen el rol PRACTICANTE', () => {
    expect(rol('practicante/problemas-asignados')).toBe('PRACTICANTE');
  });

  it('el flujo de asignación del coach comparte su estado entre los tres pasos y ya no tiene el paso de destinatarios', () => {
    const flujo = privateRoutes.find((r) => r.path === 'coach/asignar-problema');
    expect(flujo?.providers).toContain(AssignmentStore);
    expect(flujo?.children?.map((paso) => paso.path)).toEqual(['', 'configurar', 'confirmar']);
  });
});

describe('rutas con parámetros de problemas asignados', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_URL, useValue: '/api' },
      ],
    }),
  );
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    TestBed.inject(Session).logout();
  });

  it('el detalle del practicante lleva el id de la asignación en la ruta y pide ese problema', async () => {
    TestBed.inject(Session).startDemo('PRACTICANTE');
    await RouterTestingHarness.create('/practicante/problemas-asignados/detalle/51?teamId=12');
    expect(TestBed.inject(Router).url).toBe('/practicante/problemas-asignados/detalle/51?teamId=12');
    const request = TestBed.inject(HttpTestingController).expectOne('/api/problems/assigned/51');
    expect(request.request.method).toBe('GET');
    request.flush({}, { status: 404, statusText: 'Not Found' });
  });

  it('el detalle sin id de asignación ya no existe', async () => {
    TestBed.inject(Session).startDemo('PRACTICANTE');
    await RouterTestingHarness.create('/practicante/problemas-asignados/detalle');
    expect(TestBed.inject(Router).url).toBe('/');
  });
});
