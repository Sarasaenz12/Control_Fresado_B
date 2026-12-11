import type { UserRecord } from '../domain/user.js';

/** API pública de lectura de usuarios para otros módulos (auth). Quien la usa no toca la tabla. */
export abstract class UsersLookup {
  abstract findByEmail(email: string): Promise<UserRecord | null>;
  abstract findById(id: string): Promise<UserRecord | null>;
}
