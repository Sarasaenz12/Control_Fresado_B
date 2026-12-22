import { z } from 'zod';
import { passwordSchema } from '../../../common/security/password-schema.js';

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().default(null);
const email = z.string().trim().email().max(254);

export const registerClientSchema = z.object({
  email,
  password: passwordSchema,
  name: z.string().trim().min(1).max(100),
  /** Con ReTHUS es doctor; vacío, técnico-cliente. */
  rethus: optionalText(20),
  clinic: optionalText(100),
  phone: optionalText(40),
  /** Sin aceptar la política de tratamiento de datos no hay cuenta (Ley 1581). */
  acceptsDataPolicy: z.literal(true),
});
export type RegisterClientDto = z.infer<typeof registerClientSchema>;

export const loginClientSchema = z.object({
  email,
  password: z.string().min(1).max(200),
});
export type LoginClientDto = z.infer<typeof loginClientSchema>;
