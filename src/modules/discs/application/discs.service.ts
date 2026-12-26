import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { localDay } from '../../../common/time/day-range.js';
import type { DiscRecord } from '../domain/disc.js';
import {
  findReturnDateProblem,
  type ReturnOutcome,
} from '../domain/disc-return.js';
import { normalizeReason } from '../domain/number-correction.js';
import { normalizeHistoricalCode } from '../domain/historical-code.js';
import {
  formatDiscNumber,
  nextSequence,
  type DiscSeries,
} from '../domain/disc-number.js';
import {
  DiscRepository,
  type DiscFilter,
  type DiscIntakeInfo,
  type NewHistoricalDisc,
  type OpenUse,
} from './disc-repository.js';
import {
  findHistoricalDatesProblem,
  type HistoricalInfo,
} from '../domain/historical-disc.js';
import { UserDirectory } from './user-directory.js';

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

/** Resultado de entregar un disco. */
export interface DeliveryView {
  discId: string;
  number: string;
  status: DiscRecord['status'];
  /** Nombre de quien lo recibe. */
  recipient: string;
  /** Instante de la entrega (ISO 8601, UTC). */
  deliveredAt: string;
}

/** Resultado de devolver un disco. */
export interface ReturnView {
  discId: string;
  number: string;
  status: DiscRecord['status'];
  outcome: ReturnOutcome;
  endDate: string;
}

/** Un periodo de uso: de la entrega a la devolución. */
export interface DiscUseView {
  /** Instante de la entrega (ISO 8601, UTC). */
  deliveredAt: string;
  /** Nombre de quien lo recibió. */
  recipient: string;
  /** Nombre de quien lo entregó. */
  deliveredBy: string;
  /** Día de la devolución (`AAAA-MM-DD`); nulo mientras sigue en uso. */
  endedOn: string | null;
  outcome: ReturnOutcome | null;
  /** Nombre de quien registró la devolución. */
  returnedBy: string | null;
}

/** De dónde salió un disco y por qué manos pasó. */
export interface DiscHistoryView {
  /** Nulo si el disco es histórico: su compra no está documentada. */
  intake: DiscIntakeInfo | null;
  /** Lo que se sabe de antes de Vantia; nulo en los demás. */
  historical: HistoricalInfo | null;
  /** Los más recientes primero. */
  uses: DiscUseView[];
}

export interface NumberSuggestion {
  series: DiscSeries;
  sequence: number;
  number: string;
}

/** ¿Se puede usar ese número? `reason` dice por qué no: lo tiene otro disco o quedó quemado. */
export interface NumberAvailability extends NumberSuggestion {
  available: boolean;
  reason: 'TAKEN' | 'BURNED' | null;
}

const numberOf = (d: DiscRecord) =>
  d.series && d.sequence !== null
    ? formatDiscNumber(d.series, d.sequence)
    : null;

const toView = (d: DiscRecord): DiscView => ({
  id: d.id,
  number: numberOf(d),
  status: d.status,
  historicalCode: d.historicalCode,
  referenceId: d.referenceId,
  reference: d.referenceName,
});

export class DiscsService {
  constructor(
    private readonly discs: DiscRepository,
    private readonly users: UserDirectory,
    /** Zona horaria del laboratorio: en ella se cuentan los días de entrega y devolución. */
    private readonly timeZone: string,
    /** Reloj inyectable: las pruebas fijan la hora. */
    private readonly now: () => Date = () => new Date(),
  ) {}

  list(filter: DiscFilter): Promise<DiscView[]> {
    return this.discs.list(filter).then((rows) => rows.map(toView));
  }

  async get(id: string): Promise<DiscView> {
    return toView(await this.require(id));
  }

  /** El ingreso del disco y sus periodos de uso, con los nombres de las personas. */
  async history(id: string): Promise<DiscHistoryView> {
    await this.require(id);
    const { intake, historical, uses } = await this.discs.findHistory(id);
    const names = new Map<string, string>();
    const name = async (userId: string) => {
      if (!names.has(userId)) {
        names.set(userId, (await this.users.findById(userId))?.name ?? '—');
      }
      return names.get(userId)!;
    };
    const views: DiscUseView[] = [];
    for (const u of uses) {
      views.push({
        deliveredAt: u.deliveredAt.toISOString(),
        recipient: await name(u.recipientId),
        deliveredBy: await name(u.deliveredById),
        endedOn: u.endedOn,
        outcome: u.outcome,
        returnedBy: u.returnedById ? await name(u.returnedById) : null,
      });
    }
    return { intake, historical, uses: views };
  }

  /**
   * Registra un disco que ya estaba en uso o retirado antes de Vantia. No suma existencias (nunca nace disponible) y
   * lo que no se sabe queda vacío.
   */
  async registerHistorical(input: NewHistoricalDisc): Promise<DiscView> {
    const problem = findHistoricalDatesProblem(
      input.status,
      input,
      localDay(this.now(), this.timeZone),
    );
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    const code = normalizeHistoricalCode(input.code);
    if (input.number === null && code === null) {
      throw new BusinessRuleViolation(
        'Escribe el número o el código del disco.',
        'DISC_NUMBER_REQUIRED',
      );
    }
    return toView(await this.discs.registerHistorical({ ...input, code }));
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
   * Dice si un número está libre, para validar en vivo al corregir o asignar. Es solo una ayuda: la escritura
   * vuelve a decidir (unicidad en la base), porque entre esta lectura y el guardado otro puede tomarlo.
   */
  async numberAvailability(
    series: DiscSeries,
    sequence: number,
  ): Promise<NumberAvailability> {
    const status = await this.discs.numberStatus(series, sequence);
    return {
      series,
      sequence,
      number: formatDiscNumber(series, sequence),
      available: status === 'FREE',
      reason: status === 'FREE' ? null : status,
    };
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
   * Corrige el número de un disco ya numerado (solo Camila, con motivo). Va a un número libre: ni de otro disco
   * (retirados incluidos) ni quemado. El número abandonado queda quemado y no se reutiliza. Se permite aunque el
   * disco esté en uso o tenga fresados: estos se enlazan por el id interno, que no cambia.
   */
  async correctNumber(
    id: string,
    series: DiscSeries,
    sequence: number,
    rawReason: string,
    correctedById: string,
  ): Promise<DiscView> {
    const reason = normalizeReason(rawReason);
    if (reason === null) {
      throw new BusinessRuleViolation(
        'Escribe el motivo de la corrección.',
        'REASON_REQUIRED',
      );
    }
    const disc = await this.require(id);
    if (disc.status === 'DELETED') {
      throw new BusinessRuleViolation(
        'El disco está eliminado.',
        'DISC_NOT_AVAILABLE',
      );
    }
    if (disc.series === null || disc.sequence === null) {
      throw new BusinessRuleViolation(
        'El disco no tiene número; asígnalo en lugar de corregirlo.',
        'DISC_NOT_NUMBERED',
      );
    }
    if (disc.series === series && disc.sequence === sequence) {
      throw new BusinessRuleViolation(
        'El número nuevo es el mismo que el actual.',
        'NUMBER_UNCHANGED',
      );
    }
    return toView(
      await this.discs.correctNumber({
        discId: id,
        series,
        sequence,
        reason,
        correctedById,
      }),
    );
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

  /**
   * Entrega un disco a Edgar: disponible → en uso, descuenta stock y abre el periodo de uso con quién, cuándo
   * y a quién. El disco debe tener número (Camila lo asigna antes) y el destinatario ser un técnico activo.
   * La atomicidad la da el repositorio: si dos peticiones entregan el mismo disco, solo una lo logra.
   */
  async deliver(
    id: string,
    recipientId: string,
    deliveredById: string,
  ): Promise<DeliveryView> {
    const disc = await this.require(id);
    if (disc.status !== 'AVAILABLE') {
      throw new BusinessRuleViolation(
        'Solo se entrega un disco disponible.',
        'DISC_NOT_AVAILABLE',
      );
    }
    if (disc.series === null || disc.sequence === null) {
      throw new BusinessRuleViolation(
        'Asigna el número al disco antes de entregarlo.',
        'DISC_NOT_NUMBERED',
      );
    }
    const recipient = await this.users.findById(recipientId);
    if (!recipient?.active || recipient.role !== 'TECHNICIAN') {
      throw new BusinessRuleViolation(
        'El destinatario debe ser un técnico activo.',
        'RECIPIENT_INVALID',
      );
    }
    const at = this.now();
    const delivered = await this.discs.deliver({
      discId: id,
      recipientId,
      deliveredById,
      at,
    });
    return {
      discId: delivered.id,
      number: formatDiscNumber(disc.series, disc.sequence),
      status: delivered.status,
      recipient: recipient.name,
      deliveredAt: at.toISOString(),
    };
  }

  /**
   * Camila recibe el disco: fecha final obligatoria y resultado. «Agotado» lo retira (no vuelve a existencias);
   * «reutilizable» lo deja disponible con el mismo número y la próxima entrega abrirá otro periodo de uso.
   * Todo en una transacción (repositorio). No se estima el material que queda.
   */
  async returnDisc(
    id: string,
    endDate: string,
    outcome: ReturnOutcome,
    returnedById: string,
  ): Promise<ReturnView> {
    const disc = await this.require(id);
    const open =
      disc.status === 'IN_USE' ? await this.discs.findOpenUse(id) : null;
    if (!open) {
      throw new BusinessRuleViolation(
        'Solo se devuelve un disco que está en uso.',
        'DISC_NOT_IN_USE',
      );
    }
    const problem = findReturnDateProblem(
      endDate,
      this.startDay(open),
      localDay(this.now(), this.timeZone),
    );
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    const updated = await this.discs.returnDisc({
      discId: id,
      endDate,
      outcome,
      returnedById,
    });
    return {
      discId: id,
      number: numberOf(disc) ?? disc.historicalCode ?? '',
      status: updated.status,
      outcome,
      endDate,
    };
  }

  private startDay(open: OpenUse): string | null {
    return 'deliveredAt' in open
      ? localDay(open.deliveredAt, this.timeZone)
      : open.deliveredOn;
  }

  private async require(id: string) {
    const disc = await this.discs.findById(id);
    if (!disc) throw new NotFound('El disco no existe.', 'DISC_NOT_FOUND');
    return disc;
  }
}
