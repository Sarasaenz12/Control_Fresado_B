import { UpstreamUnavailable } from '../../../common/errors/domain-error.js';
import {
  SHEETS_READ_WRITE,
  ServiceAccountAuth,
} from '../../../common/google/service-account-auth.js';
import { FormLogWriter } from '../application/ports.js';

export interface GoogleFormLogConfig {
  sheetId: string;
  /** Pestaña del formulario (`Respuestas de formulario 1`). */
  tab: string;
  /** Cuenta de servicio: la hoja debe estar compartida con este correo **como editor**. */
  clientEmail: string;
  privateKey: string;
}

/** Columna S (la siguiente a las 18 del formulario): guarda la clave de cada fila para no duplicar. */
const KEY_COLUMN = 'S';
const LAST_COLUMN = 'S';

/**
 * Escribe en la hoja del formulario con la API de Google Sheets. La clave de cada fila va en la columna S (se puede
 * ocultar), y antes de agregar se lee esa columna: una clave que ya está no se vuelve a escribir, así que reintentar
 * es seguro aunque el intento anterior haya llegado a Google. `USER_ENTERED` para que fechas y números queden como
 * si Camila los hubiera escrito (el dominio ya neutraliza lo que parezca una fórmula). Cualquier fallo se convierte
 * en `UpstreamUnavailable` sin detalles internos.
 */
export class GoogleFormLogWriter extends FormLogWriter {
  private readonly auth: ServiceAccountAuth;

  constructor(
    private readonly config: GoogleFormLogConfig,
    private readonly fetchFn: typeof fetch = fetch,
    now: () => number = () => Date.now(),
  ) {
    super();
    this.auth = new ServiceAccountAuth(config, SHEETS_READ_WRITE, fetchFn, now);
  }

  async appendMissing(rows: { key: string; cells: string[] }[]): Promise<void> {
    try {
      const present = await this.presentKeys();
      const fresh = rows.filter((r) => !present.has(r.key));
      if (fresh.length === 0) return;
      const range = `${this.config.tab}!A:${LAST_COLUMN}`;
      const response = await this.fetchFn(
        `${this.base()}/values/${encodeURIComponent(range)}:append` +
          '?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS',
        {
          method: 'POST',
          headers: await this.headers(),
          body: JSON.stringify({
            majorDimension: 'ROWS',
            values: fresh.map((r) => [...r.cells, r.key]),
          }),
        },
      );
      if (!response.ok) throw new Error(`append ${response.status}`);
    } catch {
      throw new UpstreamUnavailable(
        'No se pudo escribir en la hoja de Google. Se reintentará solo.',
        'SHEET_UNAVAILABLE',
      );
    }
  }

  private base() {
    return `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(this.config.sheetId)}`;
  }

  private async headers() {
    return {
      authorization: `Bearer ${await this.auth.accessToken()}`,
      'content-type': 'application/json',
    };
  }

  private async presentKeys(): Promise<Set<string>> {
    const range = `${this.config.tab}!${KEY_COLUMN}:${KEY_COLUMN}`;
    const response = await this.fetchFn(
      `${this.base()}/values/${encodeURIComponent(range)}?majorDimension=COLUMNS`,
      { headers: await this.headers() },
    );
    if (!response.ok) throw new Error(`keys ${response.status}`);
    const body = (await response.json()) as { values?: string[][] };
    return new Set(body.values?.[0] ?? []);
  }
}
