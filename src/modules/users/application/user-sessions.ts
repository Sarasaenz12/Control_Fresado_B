/**
 * Sesiones de refresco de las personas: el token de refresco solo vale mientras su sesión exista.
 * Cerrar sesión la borra; cambiar la clave, el rol o dar de baja a alguien borra todas las suyas
 * (eso lo hace el repositorio de usuarios, en la misma transacción que el cambio).
 */
export abstract class UserSessions {
  /** Crea una sesión que vence en `expiresAt` y devuelve su id. */
  abstract open(userId: string, expiresAt: Date): Promise<string>;
  /** Alarga una sesión viva de esa persona; `false` si no existe, venció o es de otra persona. */
  abstract renew(
    sessionId: string,
    userId: string,
    expiresAt: Date,
    now: Date,
  ): Promise<boolean>;
  abstract revoke(sessionId: string): Promise<void>;
  /** Limpieza: borra las sesiones ya vencidas. */
  abstract deleteExpired(now: Date): Promise<void>;
}
