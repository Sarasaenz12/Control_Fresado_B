import { RefreshSessions } from '../../../common/security/refresh-sessions.js';

/**
 * Sesiones de los trabajadores. Cerrar sesión la borra; cambiar la clave, el rol o dar de baja a alguien borra todas
 * las suyas (eso lo hace el repositorio de usuarios, en la misma transacción que el cambio).
 */
export abstract class UserSessions extends RefreshSessions {}
