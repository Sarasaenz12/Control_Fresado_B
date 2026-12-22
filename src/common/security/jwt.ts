import { jwtVerify, SignJWT, type JWTPayload } from 'jose';
import { Unauthenticated } from '../errors/domain-error.js';

const ALGORITHM = 'HS256';
const encode = (secret: string) => new TextEncoder().encode(secret);

/** Firma un token HS256 para `subject` que vence en `ttlSeconds`. */
export function signToken(
  claims: Record<string, unknown>,
  subject: string,
  secret: string,
  ttlSeconds: number,
): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds)
    .sign(encode(secret));
}

/** Lee un token firmado con `secret`. Cualquier fallo (firma, vencido, formato) es lo mismo: sesión inválida. */
export async function verifyToken(
  token: string,
  secret: string,
): Promise<JWTPayload & { sub: string }> {
  try {
    const { payload } = await jwtVerify(token, encode(secret), {
      algorithms: [ALGORITHM],
    });
    if (!payload.sub) throw new Unauthenticated();
    return payload as JWTPayload & { sub: string };
  } catch {
    throw new Unauthenticated('La sesión no es válida o venció.');
  }
}
