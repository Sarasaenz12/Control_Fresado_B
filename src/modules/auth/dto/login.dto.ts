import { z } from 'zod';

/** Entrada de `POST /auth/login`. Los límites evitan cuerpos absurdos; no validan la fortaleza (eso se hace al crear la contraseña). */
export const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
});
export type LoginDto = z.infer<typeof loginSchema>;
