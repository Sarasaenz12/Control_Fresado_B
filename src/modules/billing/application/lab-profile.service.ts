import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { FileStorage } from '../../../common/storage/file-storage.js';
import {
  detectFileType,
  findAttachmentProblem,
  type FileType,
} from '../../../common/storage/file-type.js';
import { normalizeLabProfile, type LabProfile } from '../domain/lab-profile.js';
import type { BillingRepository } from './billing-repository.js';
import type { PaperHeader, PaperRenderer } from './paper-renderer.js';

export interface LabProfileView extends LabProfile {
  hasLogo: boolean;
}

/** Nombre, logo y contacto de VANTIA. Un cambio vale para los papeles que se saquen después. */
export class LabProfileService {
  constructor(
    private readonly repository: BillingRepository,
    private readonly storage: FileStorage,
    private readonly renderer: PaperRenderer,
    private readonly maxBytes: number,
  ) {}

  async get(): Promise<LabProfileView> {
    const [profile, logoKey] = await Promise.all([
      this.repository.getProfile(),
      this.repository.getLogoKey(),
    ]);
    return { ...profile, hasLogo: logoKey !== null };
  }

  async save(profile: LabProfile): Promise<LabProfileView> {
    await this.repository.saveProfile(normalizeLabProfile(profile));
    return this.get();
  }

  async setLogo(bytes: Buffer): Promise<LabProfileView> {
    const problem = findAttachmentProblem(bytes, this.maxBytes);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    if (
      detectFileType(bytes) === 'application/pdf' ||
      !this.renderer.canDraw(bytes)
    ) {
      throw new BusinessRuleViolation(
        'El logo debe ser una imagen PNG o JPEG que abra bien.',
        'LOGO_INVALID',
      );
    }
    const previous = await this.repository.getLogoKey();
    const key = randomUUID();
    await this.storage.save(key, bytes);
    try {
      await this.repository.setLogoKey(key);
    } catch (error) {
      await this.storage.remove(key); // no dejar un archivo huérfano
      throw error;
    }
    if (previous) await this.storage.remove(previous);
    return this.get();
  }

  async logo(): Promise<{ bytes: Buffer; mimeType: FileType }> {
    const bytes = await this.readLogo();
    const mimeType = bytes && detectFileType(bytes);
    if (!bytes || !mimeType) {
      throw new NotFound('Todavía no hay logo.', 'LOGO_NOT_FOUND');
    }
    return { bytes, mimeType };
  }

  /** Lo que se dibuja en cada papel. */
  async header(): Promise<PaperHeader> {
    return {
      ...(await this.repository.getProfile()),
      logo: await this.readLogo(),
    };
  }

  private async readLogo(): Promise<Buffer | null> {
    const key = await this.repository.getLogoKey();
    return key ? this.storage.read(key) : null;
  }
}
