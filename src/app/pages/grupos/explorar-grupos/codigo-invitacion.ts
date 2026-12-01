import { HttpErrorResponse } from '@angular/common/http';
import { apiError, apiErrorCode } from '../../../core/api';

export const LONGITUD_CODIGO = 12;

/** Uppercases the typed value, drops anything that is not a letter or digit, and caps it at 12. */
export function normalizarCodigo(valor: string): string {
  return valor.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LONGITUD_CODIGO);
}

export function codigoValido(valor: string): boolean {
  return /^[A-Z0-9]{12}$/.test(valor);
}

/** Dialog family each stable backend join error maps to. */
export type FamiliaErrorIngreso = 'duplicada' | 'sin-cupos';

const FAMILIA_POR_CODIGO: Record<string, FamiliaErrorIngreso> = {
  ALREADY_MEMBER: 'duplicada',
  REQUEST_PENDING: 'duplicada',
  GROUP_FULL: 'sin-cupos',
  MEMBER_EXPELLED: 'sin-cupos',
  GROUP_NOT_JOINABLE: 'sin-cupos',
};

/** Which dialog a join failure opens, decided by the backend `code` (never by its text). */
export function familiaErrorIngreso(error: unknown): FamiliaErrorIngreso | null {
  return FAMILIA_POR_CODIGO[apiErrorCode(error) ?? ''] ?? null;
}

/** Spanish message for each way `POST /teams/join-by-code` can fail; switches on `code`, then on status. */
export function mensajeErrorCodigo(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status !== 0 && error.status < 500) {
    switch (apiErrorCode(error)) {
      case 'MEMBER_EXPELLED':
        return 'El coach te expulsó de este grupo; solo él puede readmitirte.';
      case 'GROUP_FULL':
        return 'Este grupo no tiene cupos disponibles por ahora.';
      case 'REQUEST_PENDING':
        return 'Ya tienes una solicitud activa en este grupo. Espera la respuesta del coach.';
      case 'ALREADY_MEMBER':
        return 'Ya eres miembro de este grupo.';
      case 'GROUP_NOT_JOINABLE':
        return apiError(error);
    }
    if (error.status === 404) {
      return 'El código no es válido. Revisa que tenga 12 letras o números e inténtalo de nuevo.';
    }
    if (error.status === 429) {
      return 'Demasiados intentos con códigos de invitación. Espera unos minutos e inténtalo de nuevo.';
    }
  }
  return apiError(error);
}
