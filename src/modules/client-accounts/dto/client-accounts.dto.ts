import { z } from 'zod';
import { CLIENT_TYPES } from '../../clients/index.js';
import { passwordSchema } from '../../../common/security/password-schema.js';

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().default(null);
const requiredText = (max: number) => z.string().trim().min(1).max(max);
const email = z.string().trim().email().max(254);

export const registerClientSchema = z.object({
  email,
  password: passwordSchema,
  name: requiredText(100),
  /** Lo que respondió a «¿Eres odontólogo?». */
  type: z.enum(CLIENT_TYPES),
  /** Obligatorio para el doctor. */
  rethus: optionalText(20),
  address: requiredText(200),
  phone: requiredText(40),
  /** Sin aceptar la política de tratamiento de datos no hay cuenta (Ley 1581). */
  acceptsDataPolicy: z.literal(true),
});
export type RegisterClientDto = z.infer<typeof registerClientSchema>;

export const loginClientSchema = z.object({
  email,
  password: z.string().min(1).max(200),
});
export type LoginClientDto = z.infer<typeof loginClientSchema>;

export const updateProfileSchema = z.object({
  name: requiredText(100),
  address: requiredText(200),
  phone: requiredText(40),
});
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;

const token = z.string().min(20).max(200);

export const confirmEmailSchema = z.object({ token });
export type ConfirmEmailDto = z.infer<typeof confirmEmailSchema>;

export const requestResetSchema = z.object({ email });
export type RequestResetDto = z.infer<typeof requestResetSchema>;

export const resetPasswordSchema = z.object({
  token,
  password: passwordSchema,
});
export type ResetPasswordDto = z.infer<typeof resetPasswordSchema>;
