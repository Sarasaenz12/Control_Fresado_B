import { createSign } from 'node:crypto';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const base64url = (data: string | Buffer) =>
  Buffer.from(data).toString('base64url');

export const SHEETS_READ_ONLY =
  'https://www.googleapis.com/auth/spreadsheets.readonly';
export const SHEETS_READ_WRITE = 'https://www.googleapis.com/auth/spreadsheets';

export interface ServiceAccount {
  /** Cuenta de servicio de Google: el Sheet debe estar compartido con este correo. */
  clientEmail: string;
  privateKey: string;
}

/**
 * Token de acceso de una cuenta de servicio de Google (JWT RS256 canjeado en el endpoint OAuth). Se guarda hasta
 * un minuto antes de vencer. Las credenciales llegan solo por variables de entorno; los errores no llevan la clave
 * ni la respuesta de Google (quien lo usa los traduce a `UpstreamUnavailable`).
 */
export class ServiceAccountAuth {
  private token: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly account: ServiceAccount,
    private readonly scope: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly now: () => number = () => Date.now(),
  ) {}

  async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > this.now())
      return this.token.value;
    const response = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: this.signAssertion(),
      }).toString(),
    });
    if (!response.ok) throw new Error(`token ${response.status}`);
    const body = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    this.token = {
      value: body.access_token,
      expiresAt: this.now() + (body.expires_in - 60) * 1000,
    };
    return body.access_token;
  }

  /** JWT RS256 firmado con la clave de la cuenta (las variables de entorno traen `\n` escapado). */
  private signAssertion(): string {
    const issuedAt = Math.floor(this.now() / 1000);
    const unsigned = [
      base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })),
      base64url(
        JSON.stringify({
          iss: this.account.clientEmail,
          scope: this.scope,
          aud: TOKEN_URL,
          iat: issuedAt,
          exp: issuedAt + 3600,
        }),
      ),
    ].join('.');
    const signature = createSign('RSA-SHA256')
      .update(unsigned)
      .sign(this.account.privateKey.replace(/\\n/g, '\n'));
    return `${unsigned}.${base64url(signature)}`;
  }
}
