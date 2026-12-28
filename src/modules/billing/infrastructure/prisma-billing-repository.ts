import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { diffFields, writeAudit } from '../../audit/index.js';
import {
  BillingRepository,
  type InvoiceRecord,
  type NewInvoice,
} from '../application/billing-repository.js';
import {
  DEFAULT_LAB_PROFILE,
  type LabImage,
  type LabProfile,
} from '../domain/lab-profile.js';

const withIssuer = {
  issuedBy: { select: { name: true } },
} satisfies Prisma.InvoiceInclude;

const toRecord = ({
  issuedBy,
  issuedById: _issuedById,
  ...invoice
}: Prisma.InvoiceGetPayload<{
  include: typeof withIssuer;
}>): InvoiceRecord => ({ ...invoice, issuedBy: issuedBy.name });

/** Los datos de VANTIA son una sola fila. */
const PROFILE_ID = 1;
const profileFields = {
  name: true,
  phone: true,
  email: true,
  address: true,
  footerNote: true,
  transferKey: true,
} satisfies Prisma.LabProfileSelect;

/** Columna y acción de la bitácora de cada imagen. */
const IMAGES = {
  logo: { column: 'logoKey', action: 'LAB_LOGO_CHANGED' },
  transferQr: { column: 'transferQrKey', action: 'LAB_TRANSFER_QR_CHANGED' },
} as const;

@Injectable()
export class PrismaBillingRepository extends BillingRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listInvoices(orderId: string) {
    const rows = await this.prisma.invoice.findMany({
      where: { orderId },
      include: withIssuer,
      orderBy: { version: 'asc' },
    });
    return rows.map(toRecord);
  }

  async addInvoice(invoice: NewInvoice) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const row = await tx.invoice.create({
          data: invoice,
          include: withIssuer,
        });
        await writeAudit(tx, {
          action: 'ORDER_INVOICE_ISSUED',
          entity: 'Order',
          entityId: invoice.orderId,
          after: { version: invoice.version, total: invoice.total },
        });
        return toRecord(row);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Otra persona sacó una factura de esta orden al mismo tiempo; revísala antes de sacar otra.',
          'INVOICE_VERSION_TAKEN',
        );
      }
      throw error;
    }
  }

  async getProfile() {
    return (
      (await this.prisma.labProfile.findUnique({
        where: { id: PROFILE_ID },
        select: profileFields,
      })) ?? DEFAULT_LAB_PROFILE
    );
  }

  async saveProfile(profile: LabProfile) {
    const changes = diffFields(await this.getProfile(), profile);
    await this.prisma.$transaction(async (tx) => {
      await tx.labProfile.upsert({
        where: { id: PROFILE_ID },
        create: { id: PROFILE_ID, ...profile },
        update: profile,
      });
      if (Object.keys(changes.after).length === 0) return;
      await writeAudit(tx, {
        action: 'LAB_PROFILE_UPDATED',
        entity: 'LabProfile',
        entityId: String(PROFILE_ID),
        ...changes,
      });
    });
    return profile;
  }

  async getImageKeys() {
    const row = await this.prisma.labProfile.findUnique({
      where: { id: PROFILE_ID },
      select: { logoKey: true, transferQrKey: true },
    });
    return {
      logo: row?.logoKey ?? null,
      transferQr: row?.transferQrKey ?? null,
    };
  }

  async setImageKey(image: LabImage, key: string) {
    const { column, action } = IMAGES[image];
    await this.prisma.$transaction(async (tx) => {
      await tx.labProfile.upsert({
        where: { id: PROFILE_ID },
        create: { id: PROFILE_ID, ...DEFAULT_LAB_PROFILE, [column]: key },
        update: { [column]: key },
      });
      await writeAudit(tx, {
        action,
        entity: 'LabProfile',
        entityId: String(PROFILE_ID),
      });
    });
  }
}
