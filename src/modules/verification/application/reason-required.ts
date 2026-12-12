import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';

/** El error de un motivo faltante o fuera de rango al revertir. */
export const reasonRequired = () =>
  new BusinessRuleViolation(
    'El motivo es obligatorio (de 3 a 200 caracteres).',
    'REVERT_REASON_REQUIRED',
  );
