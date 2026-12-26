import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  findVerificationProblem,
  type Authorization,
  type VerificationProblem,
} from '../domain/verification.js';
import type { DiscDirectory } from './directories.js';

/** Un disco y las piezas que salieron de él. */
export interface MillingEntry {
  discId: string;
  pieces: number;
}

export function refuse(problem: VerificationProblem | null): void {
  if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
}

/** El disco, si con él se puede registrar un fresado de un trabajo con esa autorización. */
export async function verifiableDisc(
  discs: DiscDirectory,
  id: string,
  authorization: Authorization,
) {
  const disc = await discs.find(id);
  if (!disc) throw new NotFound('El disco no existe.', 'DISC_NOT_FOUND');
  refuse(
    findVerificationProblem({
      authorization,
      everDelivered: disc.everDelivered,
    }),
  );
  return disc;
}
