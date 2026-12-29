import { randomUUID } from 'node:crypto';
import type { SheetRequest } from '../../domain/order-sheet.js';
import {
  OrderRequestRepository,
  type NewOrderFile,
  type OrderFileRecord,
  type RequestRecord,
  type SaveRequestInput,
} from '../order-request-repository.js';

/** Lo que pide el cliente, en memoria, para las pruebas. */
export class InMemoryOrderRequests extends OrderRequestRepository {
  readonly requests = new Map<string, RequestRecord>();
  readonly files = new Map<string, OrderFileRecord[]>();
  /** Para probar que un fallo al guardar no deja archivos huérfanos. */
  failOnAdd = false;

  find(orderId: string) {
    return Promise.resolve(this.requests.get(orderId) ?? null);
  }

  save({ orderId, details, consent }: SaveRequestInput) {
    const before = this.requests.get(orderId)?.consent ?? null;
    const declared = consent ? { by: consent.byId, at: consent.at } : before;
    const saved = { ...details, consent: details.patient ? declared : null };
    this.requests.set(orderId, saved);
    return Promise.resolve(saved);
  }

  fillFromSheet(orderId: string, { links, ...details }: SheetRequest) {
    if (!this.requests.has(orderId)) {
      this.requests.set(orderId, { ...details, consent: null });
      links.forEach((url) => this.push(orderId, { url }));
    }
    return Promise.resolve();
  }

  listFiles(orderId: string) {
    return Promise.resolve(this.files.get(orderId) ?? []);
  }

  patientNames(orderIds: string[]) {
    const named = orderIds.flatMap((id): [string, string][] => {
      const name = this.requests.get(id)?.patient?.name;
      return name ? [[id, name]] : [];
    });
    return Promise.resolve(new Map(named));
  }

  addFile({ orderId, key, name, size, uploadedById, at }: NewOrderFile) {
    if (this.failOnAdd) return Promise.reject(new Error('sin base'));
    return Promise.resolve(
      this.push(orderId, {
        stored: { key, name, size },
        uploadedBy: uploadedById,
        uploadedAt: at,
      }),
    );
  }

  removeFile(orderId: string, file: OrderFileRecord) {
    const files = this.files.get(orderId) ?? [];
    this.files.set(
      orderId,
      files.filter((f) => f.id !== file.id),
    );
    return Promise.resolve();
  }

  private push(orderId: string, over: Partial<OrderFileRecord>) {
    const files = this.files.get(orderId) ?? [];
    const file: OrderFileRecord = {
      id: randomUUID(),
      position: files.length + 1,
      stored: null,
      url: null,
      uploadedBy: null,
      uploadedAt: new Date(0),
      ...over,
    };
    this.files.set(orderId, [...files, file]);
    return file;
  }
}
