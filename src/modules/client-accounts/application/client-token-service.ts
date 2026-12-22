/** Tokens de los clientes. Se firman con claves distintas a las de los trabajadores: ninguno sirve en la otra entrada. */
export abstract class ClientTokenService {
  abstract issueAccess(accountId: string): Promise<string>;
  abstract issueRefresh(accountId: string, sessionId: string): Promise<string>;
  /** Devuelve el id de la cuenta, o lanza `Unauthenticated`. */
  abstract verifyAccess(token: string): Promise<string>;
  abstract verifyRefresh(
    token: string,
  ): Promise<{ accountId: string; sessionId: string }>;
}
