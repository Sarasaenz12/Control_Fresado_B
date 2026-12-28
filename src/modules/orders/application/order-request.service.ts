import { randomUUID } from 'node:crypto';
import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { FileStorage } from '../../../common/storage/file-storage.js';
import { safeFileName } from '../../../common/storage/file-type.js';
import {
  findConsentProblem,
  findOrderFileProblem,
  neutralFileName,
  type RequestDetails,
} from '../domain/order-request.js';
import { normalizeStatusNote } from '../domain/order-status.js';
import { editableOrder } from './order-access.js';
import type {
  OrderFileRecord,
  OrderRequestRepository,
} from './order-request-repository.js';
import type { OrdersLookup } from './orders-lookup.js';

/** Quién pide. El técnico del laboratorio solo llega a sus órdenes y sin nada que diga quién es el paciente. */
export interface Reader {
  userId: string;
  role: string;
}

export interface OrderRequestView extends RequestDetails {
  consent: { by: string; at: string } | null;
}

export interface OrderFileView {
  id: string;
  /** «Archivo 1», «Archivo 2»… No cambia aunque se quiten otros. */
  position: number;
  /** Nombre original; para el técnico, uno que no dice de quién es (`D001-archivo-1.stl`). null en los enlaces. */
  name: string | null;
  size: number | null;
  /** Enlace al Drive del formulario; null si está guardado en Vantia. */
  url: string | null;
  uploadedBy: string | null;
  uploadedAt: string;
}

const EMPTY: OrderRequestView = {
  observations: null,
  paymentMethod: null,
  patient: null,
  consent: null,
};

const isTechnician = (reader: Reader) => reader.role === 'TECHNICIAN';

const toFileView = (f: OrderFileRecord): OrderFileView => ({
  id: f.id,
  position: f.position,
  name: f.stored?.name ?? null,
  size: f.stored?.size ?? null,
  url: f.url,
  uploadedBy: f.uploadedBy,
  uploadedAt: f.uploadedAt.toISOString(),
});

/** Lo que pide el cliente además de los trabajos: observaciones, medio de pago, paciente y archivos. */
export class OrderRequestService {
  constructor(
    private readonly requests: OrderRequestRepository,
    private readonly orders: Pick<OrdersLookup, 'findById'>,
    private readonly storage: FileStorage,
    /** Tamaño máximo de cada archivo, en bytes. */
    private readonly maxBytes: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Con los datos del paciente: solo Camila y Leidy (lo cierra el controlador). */
  async get(orderId: string): Promise<OrderRequestView> {
    await this.requireOrder(orderId);
    const found = await this.requests.find(orderId);
    if (!found) return EMPTY;
    const { consent, ...details } = found;
    return {
      ...details,
      consent: consent && { by: consent.by, at: consent.at.toISOString() },
    };
  }

  async save(
    orderId: string,
    input: RequestDetails & { consent: boolean },
    userId: string,
  ): Promise<OrderRequestView> {
    await editableOrder(this.orders, orderId);
    const { consent, ...details } = input;
    const before = (await this.requests.find(orderId))?.patient ?? null;
    const problem = findConsentProblem(before, details.patient, consent);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    await this.requests.save({
      orderId,
      details,
      consent:
        consent && details.patient ? { byId: userId, at: this.now() } : null,
    });
    return this.get(orderId);
  }

  /** Lo que necesita quien fresa: indicaciones y archivos, sin paciente ni medio de pago. */
  async brief(orderId: string, reader: Reader) {
    const { number } = await this.requireOrder(orderId, reader);
    const [request, files] = await Promise.all([
      this.requests.find(orderId),
      this.requests.listFiles(orderId),
    ]);
    return {
      observations: request?.observations ?? null,
      files: files.map((f) => ({
        ...toFileView(f),
        name: f.stored && this.nameFor(reader, number, f),
        ...(isTechnician(reader) && { uploadedBy: null }),
      })),
    };
  }

  async addFile(
    orderId: string,
    file: { name: string; bytes: Buffer },
    /** null = el cliente, desde el catálogo. */
    userId: string | null,
  ): Promise<OrderFileView> {
    await editableOrder(this.orders, orderId);
    const name = safeFileName(file.name);
    const problem = findOrderFileProblem(
      { name, bytes: file.bytes },
      this.maxBytes,
    );
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    const key = randomUUID();
    await this.storage.save(key, file.bytes);
    try {
      return toFileView(
        await this.requests.addFile({
          orderId,
          key,
          name,
          size: file.bytes.length,
          uploadedById: userId,
          at: this.now(),
        }),
      );
    } catch (error) {
      await this.storage.remove(key); // no dejar un archivo huérfano
      throw error;
    }
  }

  /** También en una orden cancelada: puede ser el escaneo de otro paciente. De un enlace solo se borra el enlace. */
  async removeFile(orderId: string, fileId: string, rawReason: string) {
    await this.requireOrder(orderId);
    const file = await this.requireFile(orderId, fileId);
    const reason = normalizeStatusNote(rawReason);
    if (reason === null) {
      throw new BusinessRuleViolation(
        'Escribe el motivo, de 3 a 200 caracteres.',
        'ORDER_FILE_REASON_INVALID',
      );
    }
    await this.requests.removeFile(orderId, file, reason, this.now());
    if (file.stored) await this.storage.remove(file.stored.key);
  }

  async download(orderId: string, fileId: string, reader: Reader) {
    const order = await this.requireOrder(orderId, reader);
    const file = await this.requireFile(orderId, fileId);
    const { stored } = file;
    const bytes = stored && (await this.storage.read(stored.key));
    if (!stored || !bytes) throw this.fileNotFound();
    return {
      name: this.nameFor(reader, order.number, file),
      bytes,
    };
  }

  private nameFor(
    reader: Reader,
    orderNumber: string,
    { position, stored }: OrderFileRecord,
  ) {
    const name = stored?.name ?? '';
    return isTechnician(reader)
      ? neutralFileName(orderNumber, position, name)
      : name;
  }

  /** Para un técnico, la orden de otro no existe. */
  private async requireOrder(orderId: string, reader?: Reader) {
    const order = await this.orders.findById(orderId);
    const hidden =
      reader && isTechnician(reader) && order?.technicianId !== reader.userId;
    if (!order || hidden) {
      throw new NotFound('La orden no existe.', 'ORDER_NOT_FOUND');
    }
    return order;
  }

  private async requireFile(orderId: string, fileId: string) {
    const file = (await this.requests.listFiles(orderId)).find(
      (f) => f.id === fileId,
    );
    if (!file) throw this.fileNotFound();
    return file;
  }

  private fileNotFound() {
    return new NotFound(
      'El archivo no existe en esa orden.',
      'ORDER_FILE_NOT_FOUND',
    );
  }
}
