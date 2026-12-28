import { RefreshSessions } from '../../../common/security/refresh-sessions.js';

/** Sesiones de los clientes, en su propia tabla. */
export abstract class ClientSessions extends RefreshSessions {
  /** Cierra todas: al cambiar la contraseña nadie sigue dentro con la anterior. */
  abstract revokeAll(accountId: string): Promise<void>;
}
