import type { Role } from '../../../common/security/role.js';

export interface AccessClaims {
  userId: string;
  role: Role;
}

/** Puerto para emitir y verificar tokens: la sesión no depende de la librería JWT concreta. */
export abstract class TokenService {
  /** Token corto que acompaña cada petición. */
  abstract issueAccess(claims: AccessClaims): Promise<string>;
  /** Token largo, solo sirve para pedir otro de acceso. */
  abstract issueRefresh(userId: string): Promise<string>;
  /** Lanza `Unauthenticated` si el token es inválido, vencido o de otro tipo. */
  abstract verifyAccess(token: string): Promise<AccessClaims>;
  abstract verifyRefresh(token: string): Promise<{ userId: string }>;
}
