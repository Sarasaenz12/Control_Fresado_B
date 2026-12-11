import { createSign } from 'node:crypto';
import { UpstreamUnavailable } from '../../../common/errors/domain-error.js';
import { OrderSheetReader } from '../application/order-sheet-reader.js';

export interface GoogleSheetsConfig {
  sheetId: string;
  /** Nombre de la pestaña con las órdenes. */
  tab: string;
  /** Cuenta de servicio de Google: el Sheet debe estar compartido con este correo (solo lectura basta). */
  clientEmail: string;
  privateKey: string;
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const base64url = (data: string | Buffer) =>
  Buffer.from(data).toString('base64url');

/**
 * Lee la pestaña de órdenes con la API de Google Sheets usando una cuenta de servicio (solo lectura). Las
 * credenciales llegan únicamente por variables de entorno. Cualquier fallo de Google se convierte en
 * `UpstreamUnavailable` sin detalles internos (nunca la clave ni la respuesta de Google).
 */
export class GoogleSheetsReader extends OrderSheetReader {
  private token: { value: string; expiresAt: number } | null = null;

  constructor(
    private readonly config: GoogleSheetsConfig,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly now: () => number = () => Date.now(),
  ) {
    super();
  }

  async read(): Promise<string[][]> {
    try {
      const url =
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(this.config.sheetId)}` +
        `/values/${encodeURIComponent(this.config.tab)}?majorDimension=ROWS`;
      const response = await this.fetchFn(url, {
        headers: { authorization: `Bearer ${await this.accessToken()}` },
      });
      if (!response.ok) throw new Error(`sheets ${response.status}`);
      const body = (await response.json()) as { values?: string[][] };
      return body.values ?? [];
    } catch {
      throw new UpstreamUnavailable(
        'No se pudo leer el Sheet de Google. Intenta de nuevo en unos minutos.',
        'SHEET_UNAVAILABLE',
      );
    }
  }

  private async accessToken(): Promise<string> {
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
    // Se renueva un minuto antes de que venza.
    this.token = {
      value: body.access_token,
      expiresAt: this.now() + (body.expires_in - 60) * 1000,
    };
    return body.access_token;
  }

  /** JWT RS256 firmado con la clave de la cuenta de servicio (las variables de entorno traen `\n` escapado). */
  private signAssertion(): string {
    const issuedAt = Math.floor(this.now() / 1000);
    const unsigned = [
      base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' })),
      base64url(
        JSON.stringify({
          iss: this.config.clientEmail,
          scope: SCOPE,
          aud: TOKEN_URL,
          iat: issuedAt,
          exp: issuedAt + 3600,
        }),
      ),
    ].join('.');
    const signature = createSign('RSA-SHA256')
      .update(unsigned)
      .sign(this.config.privateKey.replace(/\\n/g, '\n'));
    return `${unsigned}.${base64url(signature)}`;
  }
}
