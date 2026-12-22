import { z } from 'zod';

/** Contraseña nueva: 10 a 72 caracteres (72 es el máximo que bcrypt distingue). */
export const passwordSchema = z.string().min(10).max(72);
