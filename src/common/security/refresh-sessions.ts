/**
 * Sesiones de refresco: el token de refresco solo vale mientras su sesión exista. `ownerId` es la persona dueña de la
 * sesión (un trabajador o la cuenta de un cliente; cada uno tiene su tabla).
 */
export abstract class RefreshSessions {
  /** Crea una sesión que vence en `expiresAt` y devuelve su id. */
  abstract open(ownerId: string, expiresAt: Date): Promise<string>;
  /** Alarga una sesión viva de esa persona; `false` si no existe, venció o es de otra persona. */
  abstract renew(
    sessionId: string,
    ownerId: string,
    expiresAt: Date,
    now: Date,
  ): Promise<boolean>;
  abstract revoke(sessionId: string): Promise<void>;
  /** Limpieza: borra las sesiones ya vencidas. */
  abstract deleteExpired(now: Date): Promise<void>;
}
