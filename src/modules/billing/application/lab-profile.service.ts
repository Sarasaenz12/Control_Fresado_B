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
import {
  normalizeLabProfile,
  type LabImage,
  type LabProfile,
} from '../domain/lab-profile.js';
import type { BillingRepository } from './billing-repository.js';
import type { PaperHeader, PaperRenderer } from './paper-renderer.js';

export interface LabProfileView extends LabProfile {
  hasLogo: boolean;
  hasTransferQr: boolean;
}

/** Cómo se llama cada imagen en sus avisos. */
const IMAGE_TEXT = {
  logo: { name: 'El logo', missing: 'Todavía no hay logo.', code: 'LOGO' },
  transferQr: {
    name: 'El código QR',
    missing: 'Todavía no hay código QR.',
    code: 'TRANSFER_QR',
  },
} satisfies Record<LabImage, object>;

/** Nombre, logo, contacto y datos para transferir de VANTIA. Un cambio vale para los papeles que se saquen después. */
export class LabProfileService {
  constructor(
    private readonly repository: BillingRepository,
    private readonly storage: FileStorage,
    private readonly renderer: PaperRenderer,
    private readonly maxBytes: number,
  ) {}

  async get(): Promise<LabProfileView> {
    const [profile, keys] = await Promise.all([
      this.repository.getProfile(),
      this.repository.getImageKeys(),
    ]);
    return {
      ...profile,
      hasLogo: keys.logo !== null,
      hasTransferQr: keys.transferQr !== null,
    };
  }

  async save(profile: LabProfile): Promise<LabProfileView> {
    await this.repository.saveProfile(normalizeLabProfile(profile));
    return this.get();
  }

  async setImage(image: LabImage, bytes: Buffer): Promise<LabProfileView> {
    const problem = findAttachmentProblem(bytes, this.maxBytes);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    if (
      detectFileType(bytes) === 'application/pdf' ||
      !this.renderer.canDraw(bytes)
    ) {
      throw new BusinessRuleViolation(
        `${IMAGE_TEXT[image].name} debe ser una imagen PNG o JPEG que abra bien.`,
        `${IMAGE_TEXT[image].code}_INVALID`,
      );
    }
    const previous = (await this.repository.getImageKeys())[image];
    const key = randomUUID();
    await this.storage.save(key, bytes);
    try {
      await this.repository.setImageKey(image, key);
    } catch (error) {
      await this.storage.remove(key); // no dejar un archivo huérfano
      throw error;
    }
    if (previous) await this.storage.remove(previous);
    return this.get();
  }

  async image(image: LabImage): Promise<{ bytes: Buffer; mimeType: FileType }> {
    const bytes = await this.read(image);
    const mimeType = bytes && detectFileType(bytes);
    if (!bytes || !mimeType) {
      const { missing, code } = IMAGE_TEXT[image];
      throw new NotFound(missing, `${code}_NOT_FOUND`);
    }
    return { bytes, mimeType };
  }

  /** Lo que se dibuja en cada papel. */
  async header(): Promise<PaperHeader> {
    return {
      ...(await this.repository.getProfile()),
      logo: await this.read('logo'),
    };
  }

  private async read(image: LabImage): Promise<Buffer | null> {
    const key = (await this.repository.getImageKeys())[image];
    return key ? this.storage.read(key) : null;
  }
}
