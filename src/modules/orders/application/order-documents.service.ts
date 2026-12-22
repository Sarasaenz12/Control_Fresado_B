import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { FileStorage } from '../../../common/storage/file-storage.js';
import {
  detectFileType,
  safeFileName,
} from '../../../common/storage/file-type.js';
import {
  readDocumentText,
  type DocumentReading,
} from '../domain/document-reading.js';
import {
  extractOrderNumber,
  isPdfComplete,
  type DocumentKind,
  type ReviewReason,
} from '../domain/order-document.js';
import { normalizeOrderNumber } from '../domain/order-number.js';
import {
  OrderDocumentRepository,
  type OrderDocumentRecord,
} from './order-document-repository.js';
import { OrderRepository } from './order-repository.js';
import { PdfTextExtractor } from './pdf-text-extractor.js';

/** Lo único que sale por la API de un PDF de orden. */
export interface OrderDocumentView {
  id: string;
  kind: DocumentKind;
  /** Nombre original, solo para mostrar. */
  name: string;
  size: number;
  status: 'LINKED' | 'PENDING_REVIEW';
  orderId: string | null;
  /** Número que traía el nombre del archivo, si traía uno claro. */
  detectedNumber: string | null;
  /** Lo leído del contenido (propuesta para revisar; no autoriza ni cambia nada). Nulo si no se pudo leer. */
  reading: DocumentReading | null;
  /** Por qué espera revisión (solo si está pendiente). */
  reviewReason: ReviewReason | null;
  uploadedAt: string;
}

const toView = (d: OrderDocumentRecord): OrderDocumentView => ({
  id: d.id,
  kind: d.kind,
  name: d.name,
  size: d.size,
  status: d.orderId === null ? 'PENDING_REVIEW' : 'LINKED',
  orderId: d.orderId,
  detectedNumber: d.detectedNumber,
  reading: d.reading,
  reviewReason: d.reviewReason,
  uploadedAt: d.uploadedAt.toISOString(),
});

/**
 * PDF de la orden de trabajo y del ticket de precios. Se asocian a la orden por el número (con ceros) que trae el
 * nombre del archivo. **Nunca se adivina**: sin número claro, con varios, de una orden que no existe, ya asociado o
 * incompleto, el PDF se guarda igual y queda pendiente de revisión con su motivo. Los archivos viven en el
 * almacenamiento (fuera del repo); la base solo guarda su descripción.
 */
export class OrderDocumentsService {
  constructor(
    private readonly docs: OrderDocumentRepository,
    private readonly orders: OrderRepository,
    private readonly storage: FileStorage,
    private readonly extractor: PdfTextExtractor,
    private readonly maxBytes: number,
    private readonly now: () => Date = () => new Date(),
    private readonly newKey: () => string = randomUUID,
  ) {}

  async upload(
    file: { name: string; bytes: Buffer },
    kind: DocumentKind,
    uploadedById: string,
  ): Promise<OrderDocumentView> {
    this.requireValidPdf(file.bytes);
    const name = safeFileName(file.name);
    const { orderId, detectedNumber, reviewReason, reading } = await this.match(
      name,
      kind,
      file.bytes,
    );

    const fileKey = this.newKey();
    await this.storage.save(fileKey, file.bytes);
    const base = {
      kind,
      fileKey,
      name,
      size: file.bytes.length,
      detectedNumber,
      reading,
      uploadedById,
      uploadedAt: this.now(),
    };
    try {
      return toView(await this.createOrPend(base, orderId, reviewReason));
    } catch (error) {
      await this.storage.remove(fileKey); // no queda un archivo huérfano si no se pudo guardar el registro
      throw error;
    }
  }

  /** La cola de revisión, los más viejos primero. */
  async pending(): Promise<OrderDocumentView[]> {
    return (await this.docs.listPending()).map(toView);
  }

  async forOrder(orderId: string): Promise<OrderDocumentView[]> {
    return (await this.docs.listByOrder(orderId)).map(toView);
  }

  /** Camila resuelve un pendiente: lo asocia a la orden con ese número. */
  async assign(id: string, rawNumber: string): Promise<OrderDocumentView> {
    const doc = await this.require(id);
    const number = normalizeOrderNumber(rawNumber);
    if (number === null) {
      throw new BusinessRuleViolation(
        'El número de orden debe tener de 1 a 5 dígitos, o la letra D o T y su número (D001).',
        'ORDER_NUMBER_INVALID',
      );
    }
    const order = await this.orders.findByNumber(number);
    if (!order) throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    return toView(await this.docs.link(doc.id, order.id));
  }

  async download(id: string): Promise<{ name: string; bytes: Buffer }> {
    const doc = await this.require(id);
    const bytes = await this.storage.read(doc.fileKey);
    if (!bytes)
      throw new NotFound(
        'El archivo ya no está en el almacenamiento.',
        'DOCUMENT_FILE_MISSING',
      );
    return { name: doc.name, bytes };
  }

  private requireValidPdf(bytes: Buffer) {
    if (bytes.length === 0) {
      throw new BusinessRuleViolation(
        'El archivo está vacío.',
        'DOCUMENT_EMPTY',
      );
    }
    if (bytes.length > this.maxBytes) {
      throw new BusinessRuleViolation(
        `El archivo supera el máximo de ${Math.floor(this.maxBytes / 1024 / 1024)} MB.`,
        'DOCUMENT_TOO_LARGE',
      );
    }
    if (detectFileType(bytes) !== 'application/pdf') {
      throw new BusinessRuleViolation(
        'Solo se aceptan archivos PDF.',
        'DOCUMENT_NOT_PDF',
      );
    }
  }

  /** Lee el texto del PDF; null si no trae texto legible o no tiene la forma esperada (nunca se inventa). */
  private async read(bytes: Buffer): Promise<DocumentReading | null> {
    const text = await this.extractor.extract(bytes);
    return text === null ? null : readDocumentText(text);
  }

  /**
   * A qué orden va el PDF, o por qué no se puede decidir. El número sale del nombre del archivo y, si el nombre no
   * trae ninguno, del contenido; si los dos existen y no coinciden, o el PDF es de otra clase, queda en revisión.
   */
  private async match(name: string, kind: DocumentKind, bytes: Buffer) {
    const fromName = extractOrderNumber(name);
    const nameNumber = 'number' in fromName ? fromName.number : null;
    if (!isPdfComplete(bytes))
      return this.pend(nameNumber, null, 'PDF_INCOMPLETE');

    const reading = await this.read(bytes);
    if (reading === null)
      return this.pend(nameNumber, null, 'CONTENT_UNREADABLE');
    if (reading.documentType !== kind)
      return this.pend(nameNumber ?? reading.number, reading, 'KIND_MISMATCH');
    if ('problem' in fromName && fromName.problem === 'NUMBER_AMBIGUOUS') {
      return this.pend(null, reading, 'NUMBER_AMBIGUOUS');
    }
    if (nameNumber !== null && nameNumber !== reading.number) {
      return this.pend(nameNumber, reading, 'NUMBER_MISMATCH');
    }
    const number = nameNumber ?? reading.number;
    const order = await this.orders.findByNumber(number);
    return order
      ? {
          orderId: order.id,
          detectedNumber: number,
          reviewReason: null,
          reading,
        }
      : this.pend(number, reading, 'ORDER_NOT_FOUND');
  }

  private pend(
    detectedNumber: string | null,
    reading: DocumentReading | null,
    reviewReason: ReviewReason,
  ) {
    return { orderId: null, detectedNumber, reviewReason, reading };
  }

  /** Si otro PDF ganó el lugar entre tanto, este queda pendiente (`ALREADY_LINKED`): subirlo nunca falla por eso. */
  private async createOrPend(
    base: Omit<
      Parameters<OrderDocumentRepository['create']>[0],
      'orderId' | 'reviewReason'
    >,
    orderId: string | null,
    reviewReason: ReviewReason | null,
  ) {
    try {
      return await this.docs.create({ ...base, orderId, reviewReason });
    } catch (error) {
      if (!(error instanceof Conflict) || orderId === null) throw error;
      return this.docs.create({
        ...base,
        orderId: null,
        reviewReason: 'ALREADY_LINKED',
      });
    }
  }

  private async require(id: string) {
    const doc = await this.docs.findById(id);
    if (!doc)
      throw new NotFound('El documento no existe.', 'DOCUMENT_NOT_FOUND');
    return doc;
  }
}
