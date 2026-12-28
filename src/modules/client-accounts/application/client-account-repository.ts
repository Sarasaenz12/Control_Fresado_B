import type { ClientData } from '../../clients/index.js';

export interface NewClientAccount {
  email: string;
  passwordHash: string;
  policyAcceptedAt: Date;
  profile: ClientData;
}

export interface ClientAccountRecord extends Omit<NewClientAccount, 'profile'> {
  id: string;
  emailVerifiedAt: Date | null;
  /** Nulo: todavía sin ficha, y entonces `profile` trae lo que escribió al registrarse. */
  clientId: string | null;
  profile: ClientData | null;
}

/** Cuentas guardadas. Un correo repetido responde `Conflict` (`ACCOUNT_EXISTS`). */
export abstract class ClientAccountRepository {
  abstract create(account: NewClientAccount): Promise<ClientAccountRecord>;
  /** Une la cuenta con su ficha; desde ahí los datos salen de la ficha. `Conflict` si la ficha es de otra cuenta. */
  abstract link(id: string, clientId: string): Promise<ClientAccountRecord>;
  /** Lo que escribió, mientras no tenga ficha. */
  abstract saveProfile(id: string, profile: ClientData): Promise<void>;
  abstract markVerified(id: string, at: Date): Promise<void>;
  abstract setPassword(id: string, passwordHash: string): Promise<void>;
  abstract findByEmail(email: string): Promise<ClientAccountRecord | null>;
  abstract findById(id: string): Promise<ClientAccountRecord | null>;
}
