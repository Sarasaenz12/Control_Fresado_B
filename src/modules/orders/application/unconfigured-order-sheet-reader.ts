import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import { OrderSheetReader } from './order-sheet-reader.js';

/** Lector por defecto cuando no hay credenciales de Google en el entorno: avisa qué falta en vez de fallar callado. */
export class UnconfiguredOrderSheetReader extends OrderSheetReader {
  read(): Promise<string[][]> {
    return Promise.reject(
      new BusinessRuleViolation(
        'Faltan las credenciales de Google (GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY).',
        'SYNC_NOT_CONFIGURED',
      ),
    );
  }
}
