import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import type { DiscRecord } from '../domain/disc.js';
import { normalizeHistoricalCode } from '../domain/historical-code.js';
import {
  formatDiscNumber,
  nextSequence,
  type DiscSeries,
} from '../domain/disc-number.js';
import { DiscRepository, type DiscFilter } from './disc-repository.js';

/** Lo único que sale por la API de un disco. */
export interface DiscView {
  id: string;
  /** `#228`, `PM10`, `J01`; null mientras Camila no lo asigna. */
  number: string | null;
  status: DiscRecord['status'];
  /** Etiqueta antigua fuera de las series, si tiene. */
  historicalCode: string | null;
  referenceId: string;
  /** Medida corta de la referencia: `98×18 A2`. */
  reference: string;
}

export interface NumberSuggestion {
  series: DiscSeries;
  sequence: number;
  number: string;
}

const toView = (d: DiscRecord): DiscView => ({
  id: d.id,
  number:
    d.series && d.sequence !== null
      ? formatDiscNumber(d.series, d.sequence)
      : null,
  status: d.status,
  historicalCode: d.historicalCode,
  referenceId: d.referenceId,
  reference: d.referenceName,
});

export class DiscsService {
  constructor(private readonly discs: DiscRepository) {}

  list(filter: DiscFilter): Promise<DiscView[]> {
    return this.discs.list(filter).then((rows) => rows.map(toView));
  }

  async get(id: string): Promise<DiscView> {
    return toView(await this.require(id));
  }

  /** El siguiente número de la serie. Es una sugerencia: quien asigna primero se lo queda, el otro recibe 409. */
  async suggestNumber(series: DiscSeries): Promise<NumberSuggestion> {
    const sequence = nextSequence(
      series,
      await this.discs.highestSequence(series),
    );
    return { series, sequence, number: formatDiscNumber(series, sequence) };
  }

  /**
   * Asigna el número antes de entregar. Solo a un disco disponible y sin número: cambiar uno ya asignado es una
   * corrección (con motivo y rastro), no esto. La unicidad la decide la base de datos, no una lectura previa.
   */
  async assignNumber(
    id: string,
    series: DiscSeries,
    sequence: number,
  ): Promise<DiscView> {
    const disc = await this.require(id);
    if (disc.status !== 'AVAILABLE') {
      throw new BusinessRuleViolation(
        'Solo se numera un disco disponible.',
        'DISC_NOT_AVAILABLE',
      );
    }
    if (disc.series !== null) {
      throw new Conflict(
        'El disco ya tiene número; para cambiarlo usa la corrección.',
        'DISC_ALREADY_NUMBERED',
      );
    }
    return toView(await this.discs.assignNumber(id, series, sequence));
  }

  /**
   * Pone, cambia o quita (null o vacío) el código histórico. Es una etiqueta aparte del número: no entra a ningún
   * contador. No se toca en discos eliminados.
   */
  async setHistoricalCode(id: string, raw: string | null): Promise<DiscView> {
    const disc = await this.require(id);
    if (disc.status === 'DELETED') {
      throw new BusinessRuleViolation(
        'El disco está eliminado.',
        'DISC_NOT_AVAILABLE',
      );
    }
    return toView(
      await this.discs.setHistoricalCode(id, normalizeHistoricalCode(raw)),
    );
  }

  private async require(id: string) {
    const disc = await this.discs.findById(id);
    if (!disc) throw new NotFound('El disco no existe.', 'DISC_NOT_FOUND');
    return disc;
  }
}
