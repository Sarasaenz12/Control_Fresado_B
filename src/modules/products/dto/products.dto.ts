import { z } from 'zod';
import {
  PRODUCT_CATEGORIES,
  PRODUCT_QUESTIONS,
  type Audience,
} from '../domain/product.js';

/** Segmento de la URL → público. */
export const AUDIENCE_BY_SEGMENT = {
  doctor: 'DOCTOR',
  'dental-technician': 'DENTAL_TECHNICIAN',
  public: 'PUBLIC',
} as const satisfies Record<string, Audience>;

export const audienceSegmentSchema = z.enum(
  Object.keys(AUDIENCE_BY_SEGMENT) as [keyof typeof AUDIENCE_BY_SEGMENT],
);

export const idSchema = z.string().uuid();

/** Tope de cordura para detectar un cero de más; ningún producto del catálogo se le acerca. */
const MAX_PRICE = 100_000_000;

export const versionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  /** La frase corta de la tarjeta. */
  summary: z.string().trim().max(160).default(''),
  description: z.string().trim().max(600).default(''),
  note: z.string().trim().max(200).nullable().default(null),
  facts: z.array(z.string().trim().max(80)).max(8).default([]),
  /** Pesos, sin decimales. `null` = «A cotizar». Obligatorio salvo en la versión pública, que no lo lleva. */
  price: z.number().int().min(1).max(MAX_PRICE).nullable().optional(),
  active: z.boolean().default(true),
});
export type VersionDto = z.infer<typeof versionSchema>;

const productFields = {
  category: z.enum(PRODUCT_CATEGORIES),
  /** Qué se le pregunta al cliente al pedirlo. */
  questions: z.enum(PRODUCT_QUESTIONS),
  material: z.string().trim().min(1).max(60).nullable(),
  /** Estrellas de nivel estético, de 1 a 5; `null` = no aplica. */
  aestheticLevel: z.number().int().min(1).max(5).nullable(),
  /** Lugar dentro de su categoría; `null` = al final, por nombre. */
  position: z.number().int().min(0).max(10_000).nullable(),
};

export const createProductSchema = z.object({
  category: productFields.category,
  /** Sin él, sale de la categoría. */
  questions: productFields.questions.optional(),
  material: productFields.material.default(null),
  aestheticLevel: productFields.aestheticLevel.default(null),
  position: productFields.position.default(null),
  versions: z.object({
    DOCTOR: versionSchema.optional(),
    DENTAL_TECHNICIAN: versionSchema.optional(),
    PUBLIC: versionSchema.optional(),
  }),
});
export type CreateProductDto = z.infer<typeof createProductSchema>;

export const updateProductSchema = z.object(productFields).partial();
export type UpdateProductDto = z.infer<typeof updateProductSchema>;
