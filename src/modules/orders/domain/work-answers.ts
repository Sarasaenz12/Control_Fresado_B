export const MOUNTINGS = ['TOOTH', 'IMPLANT', 'BOTH'] as const;
/** Quién dice el color que falta: el cliente, o VANTIA con una toma de color. */
export const COLOR_PENDING = ['CLIENT', 'VANTIA'] as const;
/** Cómo llega la información del implante: archivos del escáner, o modelos con análogos. */
export const IMPLANT_INFO = ['DIGITAL', 'ANALOG'] as const;

/**
 * Lo que se pregunta de un trabajo y no cabe en dientes ni color. Solo trae lo respondido: qué se pregunta en cada
 * producto lo decide su ficha, y nada es obligatorio aquí.
 */
export interface WorkAnswers {
  mounting?: (typeof MOUNTINGS)[number];
  /** Solo con `BOTH`: cuáles van sobre implante. */
  implantTeeth?: number[];
  colorPending?: (typeof COLOR_PENDING)[number];
  anodizing?: string;
  /** Bicolor: el otro color. Cada color se cobra. */
  secondAnodizing?: string;
  implantInfo?: (typeof IMPLANT_INFO)[number];
  /** Referencia del scan body. */
  scanBody?: string;
  /** Cuántos van se define en el diseño: queda a cotizar. */
  waitsForDesign?: boolean;
  /** Hora del laboratorio, sin zona: `2027-01-15T09:00`. */
  preferredDate?: string;
  /** Indicaciones para quien lo hace. */
  notes?: string;
}

const clean = (text?: string) => text?.trim().replace(/\s+/g, ' ');

/** Quita lo vacío y lo que ya no aplica; null = no se respondió nada. */
export function cleanAnswers(
  answers: WorkAnswers | null | undefined,
  color: string | null,
): WorkAnswers | null {
  if (!answers) return null;
  const { mounting, colorPending, preferredDate, waitsForDesign, implantInfo } =
    answers;
  const anodizing = clean(answers.anodizing);
  const secondAnodizing = anodizing && clean(answers.secondAnodizing);
  const scanBody = clean(answers.scanBody);
  const notes = clean(answers.notes);
  const implantTeeth =
    mounting === 'BOTH'
      ? [...new Set(answers.implantTeeth)].sort((a, b) => a - b)
      : [];
  const found: WorkAnswers = {
    ...(mounting && { mounting }),
    ...(implantTeeth.length > 0 && { implantTeeth }),
    ...(colorPending && !color && { colorPending }),
    ...(anodizing && { anodizing }),
    ...(secondAnodizing && { secondAnodizing }),
    ...(implantInfo && { implantInfo }),
    ...(scanBody && { scanBody }),
    ...(waitsForDesign && { waitsForDesign }),
    ...(preferredDate && { preferredDate }),
    ...(notes && { notes }),
  };
  return Object.keys(found).length > 0 ? found : null;
}

/** Un trabajo bicolor se cobra dos veces, una por color. */
export const colorsOf = (answers: WorkAnswers | null | undefined) =>
  answers?.secondAnodizing ? 2 : 1;

function mountingText({ mounting, implantTeeth }: WorkAnswers) {
  if (mounting === 'TOOTH') return 'Sobre diente';
  if (mounting === 'IMPLANT') return 'Sobre implante';
  if (mounting !== 'BOTH') return null;
  return implantTeeth?.length
    ? `Sobre implante: ${implantTeeth.join(', ')}, los demás sobre diente`
    : 'Sobre diente y sobre implante';
}

/** `2027-01-15T09:00` → `15/01/2027, 09:00`. */
const dateLabel = (date: string) =>
  date.replace(/^(\d+)-(\d+)-(\d+)T(.+)$/, '$3/$2/$1, $4');

/** En una línea, como la leen recepción, el técnico y el cliente; null = nada. */
export function describeAnswers(answers: WorkAnswers | null | undefined) {
  if (!answers) return null;
  const {
    colorPending,
    anodizing,
    secondAnodizing,
    implantInfo,
    scanBody,
    waitsForDesign,
    preferredDate,
    notes,
  } = answers;
  return (
    [
      mountingText(answers),
      colorPending &&
        `Color por confirmar${colorPending === 'VANTIA' ? ': VANTIA hace la toma' : ''}`,
      anodizing &&
        `Anodizado: ${[anodizing, secondAnodizing].filter(Boolean).join(' y ')}`,
      implantInfo &&
        `Información del implante: ${implantInfo === 'DIGITAL' ? 'digital' : 'análoga'}`,
      scanBody && `Scan body: ${scanBody}`,
      waitsForDesign && 'Esperar el diseño',
      preferredDate && `Día que le interesa: ${dateLabel(preferredDate)}`,
      notes,
    ]
      .filter(Boolean)
      .join(' · ') || null
  );
}
