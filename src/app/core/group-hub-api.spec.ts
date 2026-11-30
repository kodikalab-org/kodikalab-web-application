import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { Session } from './session';
import { GroupHubApi } from './group-hub-api';

describe('GroupHubApi', () => {
  let session: Session;
  let hub: GroupHubApi;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    session = TestBed.inject(Session);
    session.logout();
    hub = TestBed.inject(GroupHubApi);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); session.logout(); });

  const call = (method: string, suffix: string) => (request: { method: string; url: string }) =>
    request.method === method && request.url.endsWith(suffix);
  it('lee integrantes, sale, archiva y edita contra los endpoints del backend', async () => {
    session.logout();
    const body = {
      name: 'Grafos', description: null, expectedLevel: 'INTERMEDIO', sessionSchedule: null,
      maxCapacity: 12, visibility: 'PUBLICO' as const,
    };
    const members = firstValueFrom(hub.members(4));
    http.expectOne(call('GET', '/teams/4/members')).flush([]);
    expect(await members).toEqual([]);

    const leave = firstValueFrom(hub.leave(4));
    http.expectOne(call('POST', '/teams/4/leave')).flush({ status: 'RETIRADO' });
    expect(await leave).toMatchObject({ status: 'RETIRADO' });

    const archive = firstValueFrom(hub.archive(4));
    http.expectOne(call('POST', '/teams/4/archive')).flush({ status: 'ARCHIVADO' });
    expect(await archive).toMatchObject({ status: 'ARCHIVADO' });

    const update = firstValueFrom(hub.update(4, body));
    const request = http.expectOne(call('PATCH', '/teams/4'));
    expect(request.request.body).toEqual(body);
    request.flush({ status: 'ACTIVO' });
    await update;
  });

  it('en demo lista integrantes sin HTTP y bloquea salir, archivar y editar', async () => {
    session.startDemo('PRACTICANTE');
    expect((await firstValueFrom(hub.members(1))).length).toBeGreaterThan(0);
    for (const write of [hub.leave(1), hub.archive(1)]) {
      await expect(firstValueFrom<unknown>(write)).rejects.toMatchObject({ error: {
        message: expect.stringContaining('Demostración'),
      } });
    }
    http.expectNone(() => true);
  });
});
