import { statusAfterReturn } from '../../domain/disc-return.js';
import { Conflict } from '../../../../common/errors/domain-error.js';
import type { DiscRecord } from '../../domain/disc.js';
import type { DiscSeries } from '../../domain/disc-number.js';
import {
  DiscRepository,
  type CorrectionInput,
  type DeliveryInput,
  type DiscFilter,
  type DiscIntakeInfo,
  type NewHistoricalDisc,
  type OpenUse,
  type ReturnInput,
} from '../disc-repository.js';
import type { ReturnOutcome } from '../../domain/disc-return.js';
import type { HistoricalInfo } from '../../domain/historical-disc.js';

/** Repositorio en memoria para las pruebas: lo único que se simula es la base de datos. */
export class InMemoryDiscs extends DiscRepository {
  /** Periodos de uso abiertos por las entregas. */
  /** Números quemados por correcciones. */
  readonly burned: {
    series: DiscSeries;
    sequence: number;
    reason: string;
    discId: string;
    byId: string;
  }[] = [];

  readonly uses: (DeliveryInput & {
    id: number;
    endDate?: string;
    outcome?: string;
    returnedById?: string;
  })[] = [];

  /** Ingreso de cada disco (por id); sin entrada, uno de ejemplo. */
  readonly intakes = new Map<string, DiscIntakeInfo>();

  readonly historical = new Map<string, HistoricalInfo>();

  constructor(private readonly rows: DiscRecord[] = []) {
    super();
  }

  list(filter: DiscFilter) {
    return Promise.resolve(
      this.rows
        .filter(
          (d) =>
            (!filter.status || d.status === filter.status) &&
            (!filter.referenceId || d.referenceId === filter.referenceId) &&
            (!filter.unnumbered || d.series === null),
        )
        .map((d) => ({ ...d })),
    );
  }

  findById(id: string) {
    const row = this.rows.find((d) => d.id === id);
    return Promise.resolve(row ? { ...row } : null);
  }

  highestSequence(series: DiscSeries) {
    const used = [
      ...this.rows.filter((d) => d.series === series).map((d) => d.sequence!),
      ...this.burned.filter((b) => b.series === series).map((b) => b.sequence),
    ];
    return Promise.resolve(used.length ? Math.max(...used) : null);
  }

  numberStatus(series: DiscSeries, sequence: number) {
    if (this.burned.some((b) => b.series === series && b.sequence === sequence))
      return Promise.resolve('BURNED' as const);
    const taken = this.rows.some(
      (d) => d.series === series && d.sequence === sequence,
    );
    return Promise.resolve(taken ? ('TAKEN' as const) : ('FREE' as const));
  }

  assignNumber(id: string, series: DiscSeries, sequence: number) {
    const row = this.rows.find((d) => d.id === id)!;
    if (row.series !== null) {
      return Promise.reject(
        new Conflict('El disco ya tiene número.', 'DISC_ALREADY_NUMBERED'),
      );
    }
    const refusal = this.refusalFor(series, sequence);
    if (refusal) return Promise.reject(refusal);
    row.series = series;
    row.sequence = sequence;
    return Promise.resolve({ ...row });
  }

  setHistoricalCode(id: string, code: string | null) {
    const row = this.rows.find((d) => d.id === id)!;
    if (
      code !== null &&
      this.rows.some((d) => d.id !== id && d.historicalCode === code)
    ) {
      return Promise.reject(
        new Conflict(
          'Ese código histórico ya es de otro disco.',
          'HISTORICAL_CODE_TAKEN',
        ),
      );
    }
    row.historicalCode = code;
    return Promise.resolve({ ...row });
  }

  deliver(input: DeliveryInput) {
    const row = this.rows.find((d) => d.id === input.discId)!;
    if (row.status !== 'AVAILABLE' || row.series === null) {
      return Promise.reject(
        new Conflict('El disco ya no está disponible.', 'DISC_NOT_AVAILABLE'),
      );
    }
    row.status = 'IN_USE';
    this.uses.push({ ...input, id: this.uses.length + 1 });
    return Promise.resolve({ ...row });
  }

  findOpenUse(discId: string): Promise<OpenUse | null> {
    const use = this.uses.find((u) => u.discId === discId && !u.endDate);
    if (use) return Promise.resolve({ deliveredAt: use.at });
    const old = this.historical.get(discId);
    return Promise.resolve(
      old?.endedOn === null ? { deliveredOn: old.deliveredOn } : null,
    );
  }

  registerHistorical({
    number,
    code,
    referenceId,
    status,
    ...info
  }: NewHistoricalDisc) {
    const refusal = number && this.refusalFor(number.series, number.sequence);
    if (refusal) return Promise.reject(refusal);
    const row: DiscRecord = {
      id: `historical-${this.rows.length + 1}`,
      referenceId,
      referenceName: '98×18 A2',
      status,
      series: number?.series ?? null,
      sequence: number?.sequence ?? null,
      historicalCode: code,
    };
    this.rows.push(row);
    this.historical.set(row.id, info);
    return Promise.resolve({ ...row });
  }

  returnDisc(input: ReturnInput) {
    const row = this.rows.find((d) => d.id === input.discId)!;
    const use = this.uses.find((u) => u.discId === input.discId && !u.endDate);
    const old = this.historical.get(input.discId);
    if (row.status !== 'IN_USE' || (!use && old?.endedOn !== null)) {
      return Promise.reject(
        new Conflict('El disco ya no está en uso.', 'DISC_NOT_IN_USE'),
      );
    }
    if (!use) old!.endedOn = input.endDate;
    else
      Object.assign(use, {
        endDate: input.endDate,
        outcome: input.outcome,
        returnedById: input.returnedById,
      });
    row.status = statusAfterReturn(input.outcome);
    return Promise.resolve({ ...row });
  }

  correctNumber(input: CorrectionInput) {
    const row = this.rows.find((d) => d.id === input.discId)!;
    if (row.series === null || row.sequence === null) {
      return Promise.reject(
        new Conflict('El disco no tiene número.', 'DISC_NOT_NUMBERED'),
      );
    }
    const refusal = this.refusalFor(input.series, input.sequence);
    if (refusal) return Promise.reject(refusal);
    this.burned.push({
      series: row.series,
      sequence: row.sequence,
      reason: input.reason,
      discId: row.id,
      byId: input.correctedById,
    });
    row.series = input.series;
    row.sequence = input.sequence;
    return Promise.resolve({ ...row });
  }

  findHistory(discId: string) {
    const historical = this.historical.get(discId) ?? null;
    return Promise.resolve({
      historical,
      intake: historical
        ? null
        : (this.intakes.get(discId) ?? {
            id: 'intake',
            supplier: 'Proveedor',
            invoiceNumber: 'F-1',
            date: '2026-12-01',
          }),
      uses: this.uses
        .filter((u) => u.discId === discId)
        .reverse()
        .map((u) => ({
          deliveredAt: u.at,
          recipientId: u.recipientId,
          deliveredById: u.deliveredById,
          endedOn: u.endDate ?? null,
          outcome: (u.outcome as ReturnOutcome | undefined) ?? null,
          returnedById: u.returnedById ?? null,
        })),
    });
  }

  /** Por qué un número no está libre: de otro disco o quemado. */
  private refusalFor(series: DiscSeries, sequence: number) {
    if (
      this.burned.some((b) => b.series === series && b.sequence === sequence)
    ) {
      return new Conflict(
        'Ese número está quemado y no se reutiliza.',
        'NUMBER_BURNED',
      );
    }
    if (this.rows.some((d) => d.series === series && d.sequence === sequence)) {
      return new Conflict('Ese número ya está en uso.', 'NUMBER_TAKEN');
    }
    return null;
  }
}
