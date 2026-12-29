import { randomUUID } from 'node:crypto';
import { BusinessRuleViolation } from '../../../common/errors/domain-error.js';
import type { FileStorage } from '../../../common/storage/file-storage.js';
import {
  detectFileType,
  findAttachmentProblem,
  safeFileName,
} from '../../../common/storage/file-type.js';
import type { ReceiptMeta } from './payment-repository.js';

/** Valida y guarda un comprobante; si `register` falla, borra el archivo para no dejarlo huérfano. */
export async function saveReceiptFile<T>(
  storage: FileStorage,
  maxBytes: number,
  file: { name: string; bytes: Buffer },
  register: (saved: ReceiptMeta) => Promise<T>,
): Promise<T> {
  const problem = findAttachmentProblem(file.bytes, maxBytes);
  if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
  const saved = {
    key: randomUUID(),
    name: safeFileName(file.name, 'comprobante'),
    mimeType: detectFileType(file.bytes)!, // ya validado arriba
  };
  await storage.save(saved.key, file.bytes);
  try {
    return await register(saved);
  } catch (error) {
    await storage.remove(saved.key);
    throw error;
  }
}
