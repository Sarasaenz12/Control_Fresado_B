import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  findAttachmentProblem,
  detectFileType,
  safeFileName,
} from '../domain/attachment.js';
import { FileStorage } from '../../../common/storage/file-storage.js';
import { IntakeRepository, type IntakeRecord } from './intake-repository.js';

export interface UploadedFile {
  name: string;
  bytes: Buffer;
}

/** Lo que devuelve subir un adjunto: su descripción, sin la clave interna. */
export interface AttachmentView {
  name: string;
  mimeType: string;
  size: number;
}

/** Documento de factura de un ingreso (opcional): subir, reemplazar, descargar y quitar. */
export class IntakeAttachmentsService {
  constructor(
    private readonly intakes: IntakeRepository,
    private readonly storage: FileStorage,
    /** Tamaño máximo en bytes (configurable por entorno). */
    private readonly maxBytes: number,
  ) {}

  async attach(intakeId: string, file: UploadedFile): Promise<AttachmentView> {
    const previous = (await this.require(intakeId)).attachment;
    const problem = findAttachmentProblem(file.bytes, this.maxBytes);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);

    const meta = {
      key: randomUUID(),
      name: safeFileName(file.name),
      mimeType: detectFileType(file.bytes)!, // ya validado arriba
      size: file.bytes.length,
    };
    await this.storage.save(meta.key, file.bytes);
    try {
      await this.intakes.setAttachment(intakeId, meta);
    } catch (error) {
      await this.storage.remove(meta.key); // no dejar un archivo huérfano si no se pudo registrar
      throw error;
    }
    if (previous) await this.storage.remove(previous.key); // reemplazo
    return { name: meta.name, mimeType: meta.mimeType, size: meta.size };
  }

  async download(intakeId: string) {
    const { attachment } = await this.require(intakeId);
    const bytes = attachment ? await this.storage.read(attachment.key) : null;
    if (!attachment || !bytes) throw this.missing();
    return { name: attachment.name, mimeType: attachment.mimeType, bytes };
  }

  async remove(intakeId: string): Promise<void> {
    const { attachment } = await this.require(intakeId);
    if (!attachment) throw this.missing();
    await this.intakes.setAttachment(intakeId, null);
    await this.storage.remove(attachment.key);
  }

  private async require(id: string): Promise<IntakeRecord> {
    const intake = await this.intakes.findById(id);
    if (!intake)
      throw new NotFound('El ingreso no existe.', 'INTAKE_NOT_FOUND');
    return intake;
  }

  private missing() {
    return new NotFound(
      'El ingreso no tiene documento adjunto.',
      'ATTACHMENT_NOT_FOUND',
    );
  }
}
