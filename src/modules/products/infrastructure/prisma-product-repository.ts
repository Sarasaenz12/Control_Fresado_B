import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { diffFields, writeAudit } from '../../audit/index.js';
import {
  ProductRepository,
  type ProductData,
  type ProductRecord,
} from '../application/product-repository.js';
import {
  AUDIENCES,
  versionChanges,
  type Audience,
  type NormalizedVersion,
  type PhotoMeta,
  type VersionContent,
} from '../domain/product.js';

const include = { versions: true } satisfies Prisma.ProductInclude;
type Row = Prisma.ProductGetPayload<{ include: typeof include }>;

const toContent = (row: Row['versions'][number]): VersionContent => ({
  name: row.name,
  summary: row.summary,
  description: row.description,
  note: row.note,
  facts: row.facts,
  price: row.price,
  active: row.active,
});

const toRecord = (row: Row): ProductRecord => ({
  id: row.id,
  category: row.category,
  questions: row.questions,
  material: row.material,
  aestheticLevel: row.aestheticLevel,
  position: row.position,
  photo:
    row.photoKey && row.photoMimeType
      ? { key: row.photoKey, mimeType: row.photoMimeType }
      : null,
  versions: Object.fromEntries(
    row.versions.map((version) => [version.audience, toContent(version)]),
  ),
});

@Injectable()
export class PrismaProductRepository extends ProductRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list() {
    return (await this.prisma.product.findMany({ include })).map(toRecord);
  }

  async findById(id: string) {
    const row = await this.prisma.product.findUnique({
      where: { id },
      include,
    });
    return row && toRecord(row);
  }

  create(
    data: ProductData,
    versions: Partial<Record<Audience, NormalizedVersion>>,
  ) {
    return this.write(async (tx) => {
      const { id } = await tx.product.create({ data });
      await writeAudit(tx, {
        action: 'PRODUCT_CREATED',
        entity: 'Product',
        entityId: id,
        after: { ...data },
      });
      for (const audience of AUDIENCES) {
        const version = versions[audience];
        if (version) await this.writeVersion(tx, id, audience, version);
      }
      return id;
    });
  }

  update(id: string, patch: Partial<ProductData>) {
    return this.write(async (tx) => {
      const current = await tx.product.findUniqueOrThrow({ where: { id } });
      const changes = diffFields(current, patch);
      if (Object.keys(changes.after).length > 0) {
        await tx.product.update({ where: { id }, data: patch });
        await writeAudit(tx, {
          action: 'PRODUCT_UPDATED',
          entity: 'Product',
          entityId: id,
          ...changes,
        });
      }
      return id;
    });
  }

  saveVersion(id: string, audience: Audience, version: NormalizedVersion) {
    return this.write(async (tx) => {
      await this.writeVersion(tx, id, audience, version);
      return id;
    });
  }

  async setPhoto(id: string, photo: PhotoMeta | null) {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.product.findUniqueOrThrow({ where: { id } });
      await tx.product.update({
        where: { id },
        data: {
          photoKey: photo?.key ?? null,
          photoMimeType: photo?.mimeType ?? null,
        },
      });
      await writeAudit(tx, {
        action: 'PRODUCT_PHOTO_CHANGED',
        entity: 'Product',
        entityId: id,
        before: { hasPhoto: current.photoKey !== null },
        after: { hasPhoto: photo !== null },
      });
    });
  }

  private async writeVersion(
    tx: Prisma.TransactionClient,
    productId: string,
    audience: Audience,
    version: NormalizedVersion,
  ) {
    // Bloquea la ficha: dos cambios a la vez dejarían un «antes» equivocado en el historial de precios.
    await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${productId} FOR UPDATE`;
    const where = { productId_audience: { productId, audience } };
    const current = await tx.productVersion.findUnique({ where });
    await tx.productVersion.upsert({
      where,
      create: { productId, audience, ...version },
      update: version,
    });
    for (const change of versionChanges(
      audience,
      current && toContent(current),
      version,
    )) {
      await writeAudit(tx, {
        ...change,
        entity: 'Product',
        entityId: productId,
      });
    }
  }

  /** Ejecuta el cambio en una transacción y devuelve la ficha como quedó; traduce el choque de nombre. */
  private async write(
    change: (tx: Prisma.TransactionClient) => Promise<string>,
  ): Promise<ProductRecord> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const id = await change(tx);
        return toRecord(
          await tx.product.findUniqueOrThrow({ where: { id }, include }),
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Ya existe un producto con ese nombre para ese público.',
          'PRODUCT_NAME_EXISTS',
        );
      }
      throw error;
    }
  }
}
