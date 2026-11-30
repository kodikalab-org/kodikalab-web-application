import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { ProfileApi } from './profile-api';

describe('ProfileApi onboarding drafts', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
  });
  afterEach(() => sessionStorage.clear());

  it('keeps the drafts in sessionStorage so a new instance (page refresh) restores them', () => {
    const first = TestBed.inject(ProfileApi);
    first.competitive = { nivel: 'INTERMEDIO', experiencia: 12, franja: 'Noche', dias: ['Lun'], objetivo: 'Mejorar mi nivel' };
    first.academic = { codigo: 'U1', carrera: 'C', ciclo: '3.º ciclo', distrito: '' };
    first.coach = { especialidad: 'Grafos', organizacion: '', anios: 2 };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    const second = TestBed.inject(ProfileApi);
    expect(second.competitive).toEqual({ nivel: 'INTERMEDIO', experiencia: 12, franja: 'Noche', dias: ['Lun'], objetivo: 'Mejorar mi nivel' });
    expect(second.academic.codigo).toBe('U1');
    expect(second.coach.anios).toBe(2);
  });

  it('reset clears memory and storage', () => {
    const api = TestBed.inject(ProfileApi);
    api.competitive = { nivel: 'AVANZADO', experiencia: 1, franja: null, dias: [], objetivo: null };
    api.reset();
    expect(api.competitive.nivel).toBeNull();
    expect(sessionStorage.getItem('kodikalab.onboarding.draft')).toBeNull();
  });
});
