export interface LoginThrottleOptions {
  /** Fallos seguidos que disparan el bloqueo. */
  maxFailures: number;
  /** Duración del bloqueo, en milisegundos. */
  lockMs: number;
  /** Reloj inyectable (las pruebas lo controlan). */
  now?: () => number;
}

/** Bloqueo de las dos entradas: 5 fallos seguidos, 15 minutos. */
export const LOGIN_LOCK: LoginThrottleOptions = {
  maxFailures: 5,
  lockMs: 15 * 60_000,
};

interface Entry {
  failures: number;
  lockedUntil: number;
}

/**
 * Bloqueo temporal por correo tras varios intentos fallidos de inicio de sesión.
 * Regla pura y en memoria: suficiente para un solo proceso. Si la API se replica,
 * el estado debería moverse a un almacén compartido (no hace falta hoy).
 */
export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();
  private readonly now: () => number;

  constructor(private readonly options: LoginThrottleOptions) {
    this.now = options.now ?? Date.now;
  }

  /** Milisegundos que faltan para que el correo pueda volver a intentar; 0 si no está bloqueado. */
  lockedForMs(email: string): number {
    const entry = this.entries.get(this.key(email));
    if (!entry) return 0;
    const remaining = entry.lockedUntil - this.now();
    if (remaining > 0) return remaining;
    // El bloqueo ya venció: se empieza de cero.
    if (entry.lockedUntil > 0) this.entries.delete(this.key(email));
    return 0;
  }

  recordFailure(email: string): void {
    this.lockedForMs(email); // limpia un bloqueo vencido para no arrastrar fallos viejos
    const key = this.key(email);
    const entry = this.entries.get(key) ?? { failures: 0, lockedUntil: 0 };
    entry.failures += 1;
    if (entry.failures >= this.options.maxFailures) {
      entry.lockedUntil = this.now() + this.options.lockMs;
    }
    this.entries.set(key, entry);
  }

  /** Un inicio de sesión correcto borra el historial de fallos. */
  reset(email: string): void {
    this.entries.delete(this.key(email));
  }

  private key(email: string) {
    return email.trim().toLowerCase();
  }
}
