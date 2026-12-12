import { AsyncLocalStorage } from 'node:async_hooks';

interface AuditContextValue {
  actorId: string | null;
}

const storage = new AsyncLocalStorage<AuditContextValue>();

/**
 * Quién hace la petición actual, disponible para cualquier código que se ejecute dentro de ella sin pasarlo por
 * todas las firmas. Lo fija el interceptor global después de autenticar. Fuera de una petición (la sincronización
 * de órdenes, la cola de la hoja) no hay actor: la acción queda a nombre del sistema.
 */
export const AuditContext = {
  run<T>(actorId: string | null, work: () => T): T {
    return storage.run({ actorId }, work);
  },
  actorId(): string | null {
    return storage.getStore()?.actorId ?? null;
  },
};
