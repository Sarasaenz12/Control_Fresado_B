import {
  BusinessRuleViolation,
  Conflict,
} from '../../../common/errors/domain-error.js';
import type { ClientsLookup } from '../../clients/index.js';
import type { TechniciansLookup } from '../../users/index.js';
import { localDay } from '../domain/due-date.js';
import {
  indexSheet,
  parseOrderRow,
  type OrderDraft,
  type SkipReason,
} from '../domain/order-sheet.js';
import { clientTypeOf } from '../domain/order-number.js';
import { defaultTechnician } from './default-technician.js';
import { OrderRepository } from './order-repository.js';
import { OrderRequestRepository } from './order-request-repository.js';
import { OrderSheetReader } from './order-sheet-reader.js';

export interface SyncSummary {
  created: number;
  /** Ya existían y su estado de pago cambió en el Sheet. */
  updated: number;
  unchanged: number;
  /** Filas anteriores a la fecha de corte (no se importan). */
  beforeCutoff: number;
  /** Filas que no se pudieron leer o guardar, con el motivo: quedan para revisión y se reintentan en la próxima corrida. */
  skipped: {
    number: string | null;
    reason: SkipReason | 'SAVE_FAILED' | 'NUMBER_TAKEN_BY_CATALOG';
  }[];
}

/**
 * Sincroniza las órdenes desde la pestaña «Órdenes» del Sheet. Es **idempotente por número de orden**: correrla
 * otra vez no duplica nada, así que reintentar tras un fallo siempre es seguro. Solo crea órdenes nuevas (desde la
 * fecha de corte, **sin importar el estado de pago**) y, en las que ya existen, actualiza **únicamente el estado de
 * pago** (el Sheet es su fuente): el área, la autorización y los procedimientos son de Camila y no se pisan.
 */
export class OrderSyncService {
  constructor(
    private readonly reader: OrderSheetReader,
    private readonly orders: OrderRepository,
    private readonly requests: OrderRequestRepository,
    private readonly clients: ClientsLookup,
    private readonly technicians: TechniciansLookup,
    private readonly timeZone: string,
    /** Primer día (`AAAA-MM-DD`, hora del laboratorio) desde el que se importan órdenes; null = sin configurar. */
    private readonly cutoffDay: string | null,
  ) {}

  async sync(): Promise<SyncSummary> {
    if (this.cutoffDay === null) {
      throw new BusinessRuleViolation(
        'Falta la fecha de corte de la sincronización (ORDERS_SYNC_FROM).',
        'SYNC_NOT_CONFIGURED',
      );
    }
    const { records, missing } = indexSheet(await this.reader.read());
    if (missing.length > 0) {
      throw new BusinessRuleViolation(
        `Al Sheet le faltan columnas: ${missing.join(', ')}.`,
        'SHEET_HEADERS_MISSING',
        { missing },
      );
    }

    const summary: SyncSummary = {
      created: 0,
      updated: 0,
      unchanged: 0,
      beforeCutoff: 0,
      skipped: [],
    };
    for (const record of records) {
      const parsed = parseOrderRow(record, this.timeZone);
      const number = (record['n° orden'] ?? '').trim() || null;
      if (!parsed.ok) {
        summary.skipped.push({ number, reason: parsed.reason });
      } else if (
        localDay(parsed.draft.receivedAt, this.timeZone) < this.cutoffDay
      ) {
        summary.beforeCutoff += 1;
      } else {
        await this.apply(parsed.draft, summary);
      }
    }
    return summary;
  }

  /** Un fallo al guardar una orden no detiene las demás: queda en `skipped` y la próxima corrida la completa. */
  private async apply(draft: OrderDraft, summary: SyncSummary) {
    try {
      const existing = await this.orders.findByNumber(draft.number);
      // Su número lo puso Vantia: la fila de la hoja es de otra persona y no puede escribir en esta orden.
      if (existing?.fromCatalog) {
        summary.skipped.push({
          number: draft.number,
          reason: 'NUMBER_TAKEN_BY_CATALOG',
        });
        return;
      }
      if (existing)
        return await this.refresh(
          existing.id,
          existing.paymentStatus,
          draft,
          summary,
        );
      try {
        // Se une al cliente que se llama así; si no hay uno claro, la orden queda con el nombre y Camila la une.
        const { request, ...order } = draft;
        const client = await this.clients.findByName(
          draft.client,
          clientTypeOf(draft.number),
        );
        const { id } = await this.orders.create({
          ...order,
          clientId: client?.id ?? null,
          technicianId: await defaultTechnician(this.technicians),
        });
        summary.created += 1;
        await this.requests.fillFromSheet(id, request);
      } catch (error) {
        // Otra corrida la creó entre la lectura y la escritura: se trata como existente, no como duplicado.
        if (!(error instanceof Conflict)) throw error;
        const raced = await this.orders.findByNumber(draft.number);
        if (!raced) throw error;
        await this.refresh(raced.id, raced.paymentStatus, draft, summary);
      }
    } catch {
      summary.skipped.push({ number: draft.number, reason: 'SAVE_FAILED' });
    }
  }

  private async refresh(
    id: string,
    current: OrderDraft['paymentStatus'],
    draft: OrderDraft,
    summary: SyncSummary,
  ) {
    // Completa las que se crearon antes de guardar esto; lo ya guardado no se pisa.
    await this.requests.fillFromSheet(id, draft.request);
    if (current === draft.paymentStatus) {
      summary.unchanged += 1;
      return;
    }
    await this.orders.setPaymentStatus(id, draft.paymentStatus);
    summary.updated += 1;
  }
}
