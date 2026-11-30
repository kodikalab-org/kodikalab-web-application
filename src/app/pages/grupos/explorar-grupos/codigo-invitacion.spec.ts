import { HttpErrorResponse } from '@angular/common/http';
import { codigoValido, familiaErrorIngreso, mensajeErrorCodigo, normalizarCodigo } from './codigo-invitacion';

describe('Código de invitación', () => {
  it('pasa a mayúsculas, descarta símbolos y limita a 12 caracteres', () => {
    expect(normalizarCodigo('ab12-cd34 ef56xyz')).toBe('AB12CD34EF56');
    expect(normalizarCodigo('a1')).toBe('A1');
  });

  it('solo valida códigos de 12 letras o números en mayúscula', () => {
    expect(codigoValido('A1B2C3D4E5F6')).toBe(true);
    expect(codigoValido('A1B2C3D4E5F')).toBe(false);
    expect(codigoValido('a1b2c3d4e5f6')).toBe(false);
    expect(codigoValido('A1B2C3D4E5F-')).toBe(false);
  });

  it('traduce los errores del servidor a mensajes claros', () => {
    const error = (status: number, message: string, code?: string) =>
      new HttpErrorResponse({ status, error: { message, code } });
    expect(mensajeErrorCodigo(error(404, 'El código de invitación no es válido'))).toContain('no es válido');
    expect(mensajeErrorCodigo(error(409, 'x', 'GROUP_FULL'))).toContain('cupos');
    expect(mensajeErrorCodigo(error(409, 'x', 'ALREADY_MEMBER'))).toContain('Ya eres miembro');
    expect(mensajeErrorCodigo(error(409, 'x', 'REQUEST_PENDING'))).toContain('solicitud activa');
    expect(mensajeErrorCodigo(error(403, 'x', 'MEMBER_EXPELLED'))).toContain('expulsó');
    expect(mensajeErrorCodigo(error(409, 'El grupo no admite ingresos', 'GROUP_NOT_JOINABLE'))).toBe('El grupo no admite ingresos');
    expect(mensajeErrorCodigo(error(403, 'Solo un practicante puede ingresar'))).toBe('Solo un practicante puede ingresar');
    expect(mensajeErrorCodigo(error(429, 'Demasiados intentos'))).toContain('Demasiados intentos');
    expect(mensajeErrorCodigo(error(0, ''))).toContain('conectar');
  });

  it('elige el diálogo según el code estable y no según el texto', () => {
    const error = (code?: string) => new HttpErrorResponse({ status: 409, error: { message: 'cupo miembro', code } });
    expect(familiaErrorIngreso(error('GROUP_FULL'))).toBe('sin-cupos');
    expect(familiaErrorIngreso(error('GROUP_NOT_JOINABLE'))).toBe('sin-cupos');
    expect(familiaErrorIngreso(error('MEMBER_EXPELLED'))).toBe('sin-cupos');
    expect(familiaErrorIngreso(error('ALREADY_MEMBER'))).toBe('duplicada');
    expect(familiaErrorIngreso(error('REQUEST_PENDING'))).toBe('duplicada');
    expect(familiaErrorIngreso(error())).toBeNull();
  });
});
