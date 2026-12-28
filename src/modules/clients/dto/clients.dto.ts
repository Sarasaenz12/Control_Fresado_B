import { z } from 'zod';
import { CLIENT_TYPES } from '../domain/client.js';

const optionalText = (max: number) => z.string().trim().max(max).nullable();

const clientFields = {
  name: z.string().trim().min(1).max(100),
  /** `DOCTOR` o `DENTAL_TECHNICIAN` (técnico-cliente). */
  type: z.enum(CLIENT_TYPES),
  /** Solo doctores; al menos 7 dígitos. */
  rethus: optionalText(20),
  address: optionalText(200),
  phone: optionalText(40),
  /** Opcional y único: con él se reconocerá al cliente cuando se registre en el portal. */
  email: z.email().max(254).nullable(),
};

export const createClientSchema = z.object({
  name: clientFields.name,
  type: clientFields.type,
  rethus: clientFields.rethus.default(null),
  address: clientFields.address.default(null),
  phone: clientFields.phone.default(null),
  email: clientFields.email.default(null),
});
export type CreateClientDto = z.infer<typeof createClientSchema>;

export const updateClientSchema = z
  .object({ ...clientFields, active: z.boolean() })
  .partial();
export type UpdateClientDto = z.infer<typeof updateClientSchema>;
