import type { Prisma } from '@prisma/client';
import { AuditContext } from '../application/audit-context.js';
import type { AuditInput } from '../domain/audit-entry.js';

/** Lo único que necesita escribir: sirve el cliente normal y el de una transacción. */
export type AuditDb = Pick<Prisma.TransactionClient, 'auditEntry'>;

const asJson = (data: AuditInput['before']) =>
  data == null ? undefined : (data as Prisma.InputJsonObject);

/**
 * Agrega una fila a la bitácora. **Se llama dentro de la misma transacción que el cambio** (`writeAudit(tx, …)`):
 * o quedan el cambio y su rastro, o ninguno de los dos. Quién lo hizo sale de la petición en curso (`AuditContext`);
 * sin petición (sincronización, tareas) queda a nombre del sistema. No hay forma de editar ni borrar lo escrito.
 */
export async function writeAudit(
  db: AuditDb,
  entry: AuditInput,
): Promise<void> {
  await db.auditEntry.create({
    data: {
      actorId: entry.actorId ?? AuditContext.actorId(),
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before: asJson(entry.before),
      after: asJson(entry.after),
      reason: entry.reason ?? null,
    },
  });
}
