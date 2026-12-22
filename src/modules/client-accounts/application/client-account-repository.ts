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
  /** Une la cuenta con su ficha; desde ahí los datos salen de la ficha. */
  abstract link(id: string, clientId: string): Promise<ClientAccountRecord>;
  abstract findByEmail(email: string): Promise<ClientAccountRecord | null>;
  abstract findById(id: string): Promise<ClientAccountRecord | null>;
}
