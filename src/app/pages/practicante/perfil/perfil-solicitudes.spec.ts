import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { CodeforcesStatsApi } from '../../../core/codeforces-stats-api';
import { Session } from '../../../core/session';
import { Perfil } from './perfil';

const membership = (groupId: number, name: string, status: string) => ({
  groupId, name, description: null, expectedLevel: null, maxCapacity: null, sessionSchedule: null,
  status: 'ACTIVO', visibility: 'PUBLICO',
  membership: { membershipId: groupId, status, teamRole: 'MIEMBRO', joinedAt: null, leftAt: null },
});

describe('Perfil (cuenta real): solicitudes y pestañas', () => {
  async function setup(params: Record<string, string> = {}) {
    await TestBed.configureTestingModule({
      imports: [Perfil],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap(params)) } },
        { provide: CodeforcesStatsApi, useValue: { load: () => of() } },
      ],
    }).compileComponents();
    TestBed.inject(Session).demo.set(null);
    const fixture = TestBed.createComponent(Perfil);
    await fixture.whenStable();
    return { fixture, root: fixture.nativeElement as HTMLElement, http: TestBed.inject(HttpTestingController) };
  }
  const texto = (root: HTMLElement) => root.textContent?.replace(/\s+/g, ' ') ?? '';

  it('lists the real memberships with their request status in the Solicitudes tab', async () => {
    const { fixture, root, http } = await setup({ tab: 'solicitudes' });
    http.expectOne('http://localhost:8080/api/teams/me').flush([
      membership(1, 'Grafos UPC', 'PENDIENTE'), membership(2, 'Maratón', 'ACTIVO'), membership(3, 'Otro', 'RECHAZADO'),
    ]);
    await fixture.whenStable();
    fixture.detectChanges();
    const contenido = texto(root);
    expect(contenido).not.toContain('pendiente de integración');
    expect(contenido).toContain('Grafos UPC');
    expect(contenido).toContain('Pendiente');
    expect(contenido).toContain('Aceptada');
    expect(contenido).toContain('Rechazada');
    expect(contenido).toContain('Todas 3');
    expect(contenido).toContain('Mostrando 3 de 3 solicitudes');
  });

  it('shows the empty state with a link to the groups when there are no memberships', async () => {
    const { fixture, root, http } = await setup({ tab: 'solicitudes' });
    http.expectOne('http://localhost:8080/api/teams/me').flush([]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(texto(root)).toContain('Aún no has enviado solicitudes');
    expect(root.querySelector('a[href="/grupos"]')).not.toBeNull();
  });

  it('removes the Submissions tab, which has no real source, and falls back to the first tab', async () => {
    const { fixture, root, http } = await setup({ tab: 'submissions' });
    http.expectOne('http://localhost:8080/api/teams/me').flush([]);
    await fixture.whenStable();
    fixture.detectChanges();
    const tabs = [...root.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent?.trim());
    expect(tabs).toEqual(['Información personal', 'Solicitudes', 'Ajustes generales']);
    expect(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toContain('Información personal');
  });
});
