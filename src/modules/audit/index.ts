// API pública del módulo audit: otros módulos solo pueden importar desde aquí.
export { AuditModule } from './audit.module.js';
export { readAudit } from './infrastructure/read-audit.js';
export { writeAudit } from './infrastructure/write-audit.js';
export type { AuditDb } from './infrastructure/write-audit.js';
export { diffFields } from './domain/changed-fields.js';
export { AUDIT_ACTIONS } from './domain/audit-entry.js';
export type {
  AuditAction,
  AuditData,
  AuditInput,
} from './domain/audit-entry.js';
