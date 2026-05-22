import { z } from 'zod';

/**
 * Email field con normalización (lowercase + trim).
 * Usar en todos los DTOs que reciban email para evitar cuentas duplicadas
 * `Test@X.com` vs `test@x.com`.
 */
export const emailField = (errMsg = 'Correo electrónico inválido') =>
  z.string().email(errMsg).trim().toLowerCase().max(254);

/**
 * Field de texto corto (nombres, labels). Max 200 chars.
 */
export const shortText = (errMsg = 'Texto requerido') =>
  z.string().trim().min(1, errMsg).max(200);

/**
 * Field de descripción / texto medio. Max 2000 chars.
 */
export const mediumText = () => z.string().trim().max(2000);

/**
 * Field de descripción larga. Max 10000 chars.
 */
export const longText = () => z.string().trim().max(10000);
