import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import { FormLogWriter } from '../application/ports.js';

/** Escritor por defecto sin credenciales o sin hoja: avisa qué falta en vez de fallar callado. */
export class UnconfiguredFormLogWriter extends FormLogWriter {
  appendMissing(): Promise<void> {
    return Promise.reject(
      new BusinessRuleViolation(
        'Falta configurar la hoja de salida (FORM_LOG_SHEET_ID y las credenciales de Google con permiso de edición).',
        'FORM_LOG_NOT_CONFIGURED',
      ),
    );
  }
}
