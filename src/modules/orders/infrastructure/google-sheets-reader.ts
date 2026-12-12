import { UpstreamUnavailable } from '../../../common/errors/domain-error.js';
import {
  SHEETS_READ_ONLY,
  ServiceAccountAuth,
} from '../../../common/google/service-account-auth.js';
import { OrderSheetReader } from '../application/order-sheet-reader.js';

export interface GoogleSheetsConfig {
  sheetId: string;
  /** Nombre de la pestaña con las órdenes. */
  tab: string;
  /** Cuenta de servicio de Google: el Sheet debe estar compartido con este correo (solo lectura basta). */
  clientEmail: string;
  privateKey: string;
}

/**
 * Lee la pestaña de órdenes con la API de Google Sheets usando una cuenta de servicio (solo lectura). Las
 * credenciales llegan únicamente por variables de entorno. Cualquier fallo de Google se convierte en
 * `UpstreamUnavailable` sin detalles internos (nunca la clave ni la respuesta de Google).
 */
export class GoogleSheetsReader extends OrderSheetReader {
  private readonly auth: ServiceAccountAuth;

  constructor(
    private readonly config: GoogleSheetsConfig,
    private readonly fetchFn: typeof fetch = fetch,
    now: () => number = () => Date.now(),
  ) {
    super();
    this.auth = new ServiceAccountAuth(config, SHEETS_READ_ONLY, fetchFn, now);
  }

  async read(): Promise<string[][]> {
    try {
      const url =
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(this.config.sheetId)}` +
        `/values/${encodeURIComponent(this.config.tab)}?majorDimension=ROWS`;
      const response = await this.fetchFn(url, {
        headers: { authorization: `Bearer ${await this.auth.accessToken()}` },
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
}
