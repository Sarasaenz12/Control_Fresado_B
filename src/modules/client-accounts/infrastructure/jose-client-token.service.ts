import { createHmac } from 'node:crypto';
import { Unauthenticated } from '../../../common/errors/domain-error.js';
import { signToken, verifyToken } from '../../../common/security/jwt.js';
import { ClientTokenService } from '../application/client-token-service.js';

export interface ClientTokenConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}

/** Clave propia de los clientes, derivada del secreto del servidor: así no hay más secretos que administrar. */
const portalKey = (secret: string) =>
  createHmac('sha256', secret).update('vantia-portal').digest('hex');

export class JoseClientTokenService extends ClientTokenService {
  private readonly accessKey: string;
  private readonly refreshKey: string;

  constructor(private readonly config: ClientTokenConfig) {
    super();
    this.accessKey = portalKey(config.accessSecret);
    this.refreshKey = portalKey(config.refreshSecret);
  }

  issueAccess(accountId: string) {
    return signToken(
      {},
      accountId,
      this.accessKey,
      this.config.accessTtlSeconds,
    );
  }

  issueRefresh(accountId: string, sessionId: string) {
    return signToken(
      { jti: sessionId },
      accountId,
      this.refreshKey,
      this.config.refreshTtlSeconds,
    );
  }

  async verifyAccess(token: string) {
    return (await verifyToken(token, this.accessKey)).sub;
  }

  async verifyRefresh(token: string) {
    const { sub, jti } = await verifyToken(token, this.refreshKey);
    if (!jti) throw new Unauthenticated();
    return { accountId: sub, sessionId: jti };
  }
}
