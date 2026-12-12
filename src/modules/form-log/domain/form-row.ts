/** Columnas del formulario de Camila (A–R, 18). Las cuatro últimas no tienen nombre útil: se escriben vacías. */
export const FORM_COLUMNS = 18;

export type ExportKind = 'VERIFICATION' | 'REPROCESS';

/** Todo lo que lleva una fila: un fresado verificado (o un reproceso) con lo que dicen la orden y el disco. */
export interface FormRowInput {
  kind: ExportKind;
  /** Id de la verificación o del reproceso. */
  id: string;
  /** Cuándo se verificó (instante UTC). */
  at: Date;
  /** Como se muestra: `#228`, `PM10`, `J01`. */
  discNumber: string;
  orderNumber: string;
  /** Doctor / responsable de la orden (Vantia no guarda pacientes). */
  client: string;
  pieces: number;
  workType: string;
  area: 'LAB' | 'CLINIC';
  brand: string;
  /** Color que dice la orden (`VITA B3`); nulo si no lo dice. */
  color: string | null;
  teeth: string | null;
  discType: string;
  /** Altura del disco en mm. */
  height: number;
  /** Motivo del reproceso; nulo en una verificación normal. */
  reason: string | null;
}

export interface FormRow {
  /** Clave de idempotencia: una sola fila por verificación o reproceso. */
  key: string;
  cells: string[];
}

const AREA_TEXT = { LAB: 'Laboratorio', CLINIC: 'Clínica' } as const;

/**
 * Con `USER_ENTERED` Google interpreta lo que empieza por `= + - @` como fórmula: un nombre de cliente así sería
 * una inyección. Se antepone `'` para que llegue como texto.
 */
export function safeCell(text: string): string {
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

function localParts(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    date: `${get('day')}/${get('month')}/${get('year')}`,
    time: `${get('hour')}:${get('minute')}:${get('second')}`,
  };
}

/**
 * Una fila del formulario («Control de discos») a partir de un fresado verificado. Es pura: mismo dato, misma
 * fila. Fecha y hora en la zona del laboratorio (`dd/mm/aaaa`). Lo que la orden no dice queda vacío: nunca se
 * inventa.
 */
export function buildFormRow(input: FormRowInput, timeZone: string): FormRow {
  const { date, time } = localParts(input.at, timeZone);
  const named = [
    `${date} ${time}`, // A Marca temporal
    date, // B Fecha
    input.discNumber, // C Número de Disco
    input.orderNumber, // D Número de Orden
    input.client, // E Nombre del Cliente/Paciente
    String(input.pieces), // F Cantidad de Unidades
    input.kind === 'REPROCESS' && input.reason
      ? `Reproceso: ${input.reason}`
      : '', // G Observaciones
    input.workType, // H Tipo de trabajo
    AREA_TEXT[input.area], // I Ubicación
    input.brand, // J Marca
    input.color ?? '', // K Color
    input.teeth ?? '', // L Dientes
    input.discType, // M Tipo de disco
    String(input.height), // N Altura Disco
  ].map(safeCell);
  const cells = [
    ...named,
    ...Array<string>(FORM_COLUMNS - named.length).fill(''),
  ];
  return { key: `${input.kind}:${input.id}`, cells };
}
