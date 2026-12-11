import { z } from 'zod';
import { ROLES } from '../../../common/security/role.js';

/** Contraseña nueva: 10 a 72 caracteres (72 es el máximo que bcrypt distingue). */
export const passwordSchema = z.string().min(10).max(72);

const roleSchema = z.enum(ROLES);

export const createUserSchema = z.object({
  email: z.string().trim().email().max(254),
  name: z.string().trim().min(1).max(100),
  role: roleSchema,
  password: passwordSchema,
});
export type CreateUserDto = z.infer<typeof createUserSchema>;

/** Edición parcial. Un cuerpo vacío es válido y no cambia nada. */
export const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  role: roleSchema.optional(),
  active: z.boolean().optional(),
});
export type UpdateUserDto = z.infer<typeof updateUserSchema>;

export const setPasswordSchema = z.object({ password: passwordSchema });
export type SetPasswordDto = z.infer<typeof setPasswordSchema>;

export const idSchema = z.string().uuid();
