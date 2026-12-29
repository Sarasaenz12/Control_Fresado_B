import type { ClientType } from '../../clients/index.js';
import {
  cleanAnswers,
  type PlacedWork,
  type WorkAnswers,
} from '../../orders/index.js';
import type { ProductView } from '../../products/index.js';

/** Un procedimiento del carrito, como lo manda el catálogo. */
export interface OrderItem {
  productId: string;
  /** Números FDI. Vacío en los servicios. */
  teeth: number[];
  /** Solo donde no la dicen los dientes: apoyos y servicios. */
  quantity: number;
  color: string | null;
  /** Lo que respondió y no cabe en dientes ni color. */
  answers: WorkAnswers | null;
  /** El precio que vio el cliente; null = «A cotizar». */
  price: number | null;
}

type Questions = ProductView['questions'];
/** Trabajos que van en dientes: sin ellos no se pueden hacer. */
const ON_TEETH: Questions[] = [
  'CROWN',
  'TOOTH',
  'PER_TOOTH',
  'PROVISIONAL',
  'SUPPORT',
  'GINGIVA',
  'ABUTMENT_COLOR',
  'ABUTMENT',
  'TOOTH_SERVICE',
];
/** Los que pueden esperar a que VANTIA los defina en el diseño: van sin dientes y a cotizar. */
const BY_DESIGN: Questions[] = ['SUPPORT', 'GINGIVA'];

export type ItemResult =
  | { ok: true; work: PlacedWork; priceChanged: boolean }
  | { ok: false; code: string; message: string };

const problem = (code: string, message: string): ItemResult => ({
  ok: false,
  code,
  message,
});

/** Comprueba un procedimiento contra el producto y le pone el precio de hoy: el que mandó el cliente solo se compara. */
export function toWork(
  item: OrderItem,
  product: ProductView | undefined,
  type: ClientType,
): ItemResult {
  const offer = product?.versions[type];
  if (!product || !offer?.active) {
    return problem(
      'PRODUCT_NOT_OFFERED',
      'Un producto de tu pedido ya no está en tu catálogo. Quítalo para continuar.',
    );
  }
  const teeth = [...new Set(item.teeth)];
  const onTeeth = ON_TEETH.includes(product.questions);
  const waits =
    Boolean(item.answers?.waitsForDesign) &&
    BY_DESIGN.includes(product.questions);
  if (onTeeth && !waits && teeth.length === 0) {
    return problem('TEETH_REQUIRED', `Elige los dientes de «${offer.name}».`);
  }
  const isSupport = product.questions === 'SUPPORT';
  if (isSupport && item.quantity < teeth.length) {
    return problem(
      'SUPPORTS_MISMATCH',
      'Hay más dientes marcados que apoyos pedidos.',
    );
  }
  const unitPrice = waits ? null : (offer.price ?? null);
  return {
    ok: true,
    priceChanged: unitPrice !== item.price,
    work: {
      workType: offer.name,
      pieces: onTeeth && !isSupport && !waits ? teeth.length : item.quantity,
      teeth: teeth.length > 0 && onTeeth ? teeth.join(',') : null,
      color: item.color,
      answers: cleanAnswers(
        { ...item.answers, waitsForDesign: waits },
        item.color,
      ),
      unitPrice,
    },
  };
}

/** El escaneo al paciente se agenda con su documento, como en el formulario. */
export const needsIdentification = (products: (ProductView | undefined)[]) =>
  products.some((p) => p?.questions === 'PATIENT_SCAN');
