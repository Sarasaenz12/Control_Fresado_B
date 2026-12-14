import { jwtVerify, SignJWT } from 'jose';
import { Unauthenticated } from '../../../common/errors/domain-error.js';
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

const ALGORITHM = 'HS256';
const encode = (secret: string) => new TextEncoder().encode(secret);

/**
 * Tokens JWT firmados con HS256. El de acceso y el de refresco usan secretos distintos:
 * así uno nunca se acepta en lugar del otro.
 */
export class JoseTokenService extends TokenService {
  constructor(private readonly config: TokenConfig) {
    super();
  }

  issueAccess({ userId, role }: AccessClaims) {
    return this.sign(
      { role },
      userId,
      this.config.accessSecret,
      this.config.accessTtlSeconds,
    );
  }

  issueRefresh(userId: string, sessionId: string) {
    return this.sign(
      { jti: sessionId },
      userId,
      this.config.refreshSecret,
      this.config.refreshTtlSeconds,
    );
  }

  async verifyAccess(token: string): Promise<AccessClaims> {
    const payload = await this.verify(token, this.config.accessSecret);
    if (!ROLES.includes(payload.role as Role)) throw new Unauthenticated();
    return { userId: payload.sub, role: payload.role as Role };
  }

  async verifyRefresh(token: string) {
    const payload = await this.verify(token, this.config.refreshSecret);
    // Sin id de sesión (un token anterior a la revocación) no se acepta: la persona inicia sesión de nuevo.
    if (!payload.jti) throw new Unauthenticated();
    return { userId: payload.sub, sessionId: payload.jti };
  }

  private sign(
    claims: Record<string, unknown>,
    subject: string,
    secret: string,
    ttlSeconds: number,
  ) {
    return new SignJWT(claims)
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds)
      .sign(encode(secret));
  }

  private async verify(token: string, secret: string) {
    try {
      const { payload } = await jwtVerify(token, encode(secret), {
        algorithms: [ALGORITHM],
      });
      if (!payload.sub) throw new Unauthenticated();
      return payload as typeof payload & { sub: string; role?: string };
    } catch {
      // Cualquier fallo (firma, vencido, formato) es lo mismo para quien llama: sesión inválida.
      throw new Unauthenticated('La sesión no es válida o venció.');
    }
  }
}
