import { HttpErrorResponse } from '@angular/common/http';
import { apiError, apiErrorCode } from './api';

const httpError = (status: number, error: unknown = null) => new HttpErrorResponse({ status, error });

describe('apiError con 403', () => {
  it('conserva el mensaje del backend y usa el texto genérico solo si falta', () => {
    expect(apiError(httpError(403, { message: 'Fuiste expulsado de este grupo' }))).toBe('Fuiste expulsado de este grupo');
    expect(apiError(httpError(403, { message: '  ' }))).toBe('No tienes permiso para realizar esta acción.');
    expect(apiError(httpError(403))).toBe('No tienes permiso para realizar esta acción.');
  });
});

describe('apiErrorCode', () => {
  it('expone el code estable del backend o null', () => {
    expect(apiErrorCode(httpError(409, { message: 'x', code: 'GROUP_FULL' }))).toBe('GROUP_FULL');
    expect(apiErrorCode(httpError(409, { message: 'x' }))).toBeNull();
    expect(apiErrorCode(httpError(409, { code: '' }))).toBeNull();
    expect(apiErrorCode(new Error('x'))).toBeNull();
  });
});
