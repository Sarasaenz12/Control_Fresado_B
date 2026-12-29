import { detectFileType } from '../../../common/storage/file-type.js';

/** Grupo del catálogo donde aparece el producto. */
export const PRODUCT_CATEGORIES = [
  'CROWN',
  'VENEER',
  'INLAY',
  'PROVISIONAL',
  'TITANIUM',
  'DIAGNOSTIC',
  'SERVICE',
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

/**
 * Qué se le pregunta al cliente al pedirlo (lo mismo que el formulario). `SUPPORT`, `GINGIVA`, `COLOR_SERVICE` y
 * `ASSISTANCE` dicen además cuáles productos se ofrecen dentro de otro: los apoyos, la encía adicional, la toma de color
 * para quien no sabe cuál es y la asistencia.
 */
export const PRODUCT_QUESTIONS = [
  'CROWN',
  'TOOTH',
  'PER_TOOTH',
  'PROVISIONAL',
  'SUPPORT',
  'GINGIVA',
  'COLOR_SERVICE',
  'ANODIZING',
  'ABUTMENT_COLOR',
  'ABUTMENT',
  'TOOTH_SERVICE',
  'IMPLANT_PARTS',
  'MODEL_PRINT',
  'ARTICULATED_MODELS',
  'IMPRESSION_MODELS',
  'ASSISTANCE',
  'MODEL_SCAN',
  'PATIENT_SCAN',
  'QUANTITY',
] as const;
export type ProductQuestions = (typeof PRODUCT_QUESTIONS)[number];

/** Las de un producto nuevo si nadie las eligió. */
export function defaultQuestions(category: ProductCategory): ProductQuestions {
  if (category === 'CROWN' || category === 'PROVISIONAL') return category;
  return ['VENEER', 'INLAY'].includes(category) ? 'PER_TOOTH' : 'QUANTITY';
}

/**
 * Públicos del catálogo. `DENTAL_TECHNICIAN` es el técnico-cliente, que compra con su lista de precios; no es el técnico
 * del laboratorio que fresa (rol `TECHNICIAN`).
 */
export const AUDIENCES = ['DOCTOR', 'DENTAL_TECHNICIAN', 'PUBLIC'] as const;
export type Audience = (typeof AUDIENCES)[number];

/** Lo que ve un público de un producto. */
export interface VersionContent {
  name: string;
  /** La frase corta de la tarjeta. */
  summary: string;
  description: string;
  note: string | null;
  /** Detalles cortos en lista («Material: disilicato de litio»). */
  facts: string[];
  /** Pesos colombianos, sin decimales. Nulo = «A cotizar» (o la versión pública, que nunca lleva precio). */
  price: number | null;
  /** Una versión que ya no se ofrece se apaga; no se borra. */
  active: boolean;
}

/** Versión lista para guardar: `key` da la unicidad del nombre dentro de su público. */
export interface NormalizedVersion extends VersionContent {
  key: string;
}

interface Problem {
  code: string;
  message: string;
}

const hasPrices = (audience: Audience) => audience !== 'PUBLIC';

/**
 * El precio se exige de forma explícita: un número, o nulo para «A cotizar». Si no llega (`undefined`) es un olvido, no
 * un producto a cotizar.
 */
export function findPriceProblem(
  audience: Audience,
  price: number | null | undefined,
): Problem | null {
  if (!hasPrices(audience)) {
    return price === undefined || price === null
      ? null
      : {
          code: 'PRODUCT_PRICE_NOT_ALLOWED',
          message: 'La versión pública no lleva precio.',
        };
  }
  return price === undefined
    ? {
        code: 'PRODUCT_PRICE_REQUIRED',
        message: 'Escribe el precio o marca el producto como «A cotizar».',
      }
    : null;
}

export const isQuoteOnly = (audience: Audience, price: number | null) =>
  hasPrices(audience) && price === null;

/** El mismo nombre sin mayúsculas, tildes ni espacios sobrantes: así se reconoce un producto. */
export const productKey = (name: string) =>
  name
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Limpia los textos y calcula la clave del nombre (sin mayúsculas, tildes ni espacios sobrantes). */
export function normalizeVersion(raw: VersionContent): NormalizedVersion {
  const name = raw.name.trim().replace(/\s+/g, ' ');
  return {
    name,
    key: productKey(name),
    summary: raw.summary.trim(),
    description: raw.description.trim(),
    note: raw.note?.trim() || null,
    facts: raw.facts.map((fact) => fact.trim()).filter(Boolean),
    price: raw.price,
    active: raw.active,
  };
}

export interface VersionChange {
  action: 'PRODUCT_VERSION_SAVED' | 'PRODUCT_PRICE_CHANGED';
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
}

const TEXT_FIELDS = [
  'name',
  'summary',
  'description',
  'note',
  'facts',
  'active',
] as const;

/**
 * Lo que queda en la bitácora al guardar una versión. El precio va en su propia acción: así el historial de precios de
 * un producto son sus `PRODUCT_PRICE_CHANGED`, empezando por el primero.
 */
export function versionChanges(
  audience: Audience,
  before: VersionContent | null,
  after: VersionContent,
): VersionChange[] {
  const changes: VersionChange[] = [];
  const changed = TEXT_FIELDS.filter(
    (field) =>
      !before || JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  );
  const pick = (from: VersionContent) => ({
    audience,
    ...Object.fromEntries(changed.map((field) => [field, from[field]])),
  });
  if (changed.length > 0) {
    changes.push({
      action: 'PRODUCT_VERSION_SAVED',
      before: before && pick(before),
      after: pick(after),
    });
  }
  if (hasPrices(audience) && before?.price !== after.price) {
    changes.push({
      action: 'PRODUCT_PRICE_CHANGED',
      before: before && { audience, price: before.price },
      after: { audience, price: after.price },
    });
  }
  return changes;
}

/** Descripción de la foto; el archivo vive en el almacenamiento. */
export interface PhotoMeta {
  /** Clave en el almacenamiento, generada por el servidor. */
  key: string;
  mimeType: string;
}

/** Valida la foto por su contenido real, no por lo que declara el cliente. */
export function findPhotoProblem(
  bytes: Uint8Array,
  maxBytes: number,
): Problem | null {
  if (bytes.length === 0)
    return { code: 'PHOTO_EMPTY', message: 'El archivo está vacío.' };
  if (bytes.length > maxBytes) {
    return {
      code: 'PHOTO_TOO_LARGE',
      message: `La foto supera el máximo de ${Math.floor(maxBytes / 1024 / 1024)} MB.`,
    };
  }
  const type = detectFileType(bytes);
  return type === 'image/png' || type === 'image/jpeg'
    ? null
    : {
        code: 'PHOTO_TYPE_INVALID',
        message: 'La foto debe ser una imagen PNG o JPEG.',
      };
}
