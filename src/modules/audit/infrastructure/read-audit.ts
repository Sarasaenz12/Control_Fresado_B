import type { AuditAction } from '../domain/audit-entry.js';
import type { AuditDb } from './write-audit.js';

/** Las entradas de unas acciones, la más reciente primero: para el módulo que las escribió y necesita leer su rastro. */
export const readAudit = (db: AuditDb, actions: AuditAction[]) =>
  db.auditEntry.findMany({
    where: { action: { in: actions } },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
  });
