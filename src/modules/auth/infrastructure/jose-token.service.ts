import { Unauthenticated } from '../../../common/errors/domain-error.js';
import { signToken, verifyToken } from '../../../common/security/jwt.js';
import { ROLES, type Role } from '../../../common/security/role.js';
import {
  TokenService,
  type AccessClaims,
} from '../application/token-service.js';

export interface TokenConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}

/**
 * Tokens JWT firmados con HS256. El de acceso y el de refresco usan secretos distintos:
 * así uno nunca se acepta en lugar del otro.
 */
export class JoseTokenService extends TokenService {
  constructor(private readonly config: TokenConfig) {
    super();
  }

  issueAccess({ userId, role }: AccessClaims) {
    return signToken(
      { role },
      userId,
      this.config.accessSecret,
      this.config.accessTtlSeconds,
    );
  }

  issueRefresh(userId: string, sessionId: string) {
    return signToken(
      { jti: sessionId },
      userId,
      this.config.refreshSecret,
      this.config.refreshTtlSeconds,
    );
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    const payload = await verifyToken(token, this.config.accessSecret);
    if (!ROLES.includes(payload.role as Role)) throw new Unauthenticated();
    return { userId: payload.sub, role: payload.role as Role };
  }

  async verifyRefresh(token: string) {
    const payload = await verifyToken(token, this.config.refreshSecret);
    // Sin id de sesión (un token anterior a la revocación) no se acepta: la persona inicia sesión de nuevo.
    if (!payload.jti) throw new Unauthenticated();
    return { userId: payload.sub, sessionId: payload.jti };
  }
}
