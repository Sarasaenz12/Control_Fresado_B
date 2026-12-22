import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import {
  findClientProblem,
  normalizeClient,
  type ClientData,
} from '../domain/client.js';

/** Deja los datos como se guardan, o lanza `BusinessRuleViolation` si rompen una regla. */
export function validClient(data: ClientData): ClientData {
  const client = normalizeClient(data);
  const problem = findClientProblem(client);
  if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
  return client;
}
