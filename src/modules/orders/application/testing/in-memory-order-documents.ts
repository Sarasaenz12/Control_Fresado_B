import { Conflict } from '../../../../common/errors/domain-error.js';
import { PdfTextExtractor } from '../pdf-text-extractor.js';
import {
  OrderDocumentRepository,
  type NewOrderDocument,
  type OrderDocumentRecord,
} from '../order-document-repository.js';

export class InMemoryOrderDocuments extends OrderDocumentRepository {
  readonly rows: (OrderDocumentRecord & { uploadedById: string })[] = [];

  create(doc: NewOrderDocument) {
    if (
      doc.orderId &&
      this.rows.some((r) => r.orderId === doc.orderId && r.kind === doc.kind)
    ) {
      return Promise.reject(
        new Conflict('Ya tiene ese PDF.', 'DOCUMENT_ALREADY_LINKED'),
      );
    }
    const row = { id: `doc-${this.rows.length + 1}`, ...doc };
    this.rows.push(row);
    return Promise.resolve({ ...row });
  }

  findById(id: string) {
    const row = this.rows.find((r) => r.id === id);
    return Promise.resolve(row ? { ...row } : null);
  }

  listPending() {
    return Promise.resolve(
      this.rows.filter((r) => r.orderId === null).map((r) => ({ ...r })),
    );
  }

  listByOrder(orderId: string) {
    return Promise.resolve(
      this.rows.filter((r) => r.orderId === orderId).map((r) => ({ ...r })),
    );
  }

  link(id: string, orderId: string) {
    const row = this.rows.find((r) => r.id === id)!;
    if (row.orderId !== null) {
      return Promise.reject(
        new Conflict('Ya no está pendiente.', 'DOCUMENT_NOT_PENDING'),
      );
    }
    if (this.rows.some((r) => r.orderId === orderId && r.kind === row.kind)) {
      return Promise.reject(
        new Conflict('Ya tiene ese PDF.', 'DOCUMENT_ALREADY_LINKED'),
      );
    }
    row.orderId = orderId;
    row.reviewReason = null;
    return Promise.resolve({ ...row });
  }
}

/** Extractor de pruebas: «lee» el cuerpo del PDF como texto; null si el cuerpo trae `SIN TEXTO`. */
export class InMemoryPdfText extends PdfTextExtractor {
  extract(bytes: Buffer) {
    const text = bytes.toString('utf8');
    return Promise.resolve(text.includes('SIN TEXTO') ? null : text);
  }
}
