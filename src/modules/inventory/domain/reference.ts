/** Referencia comercial de disco: material + marca + tipo + diámetro + altura + color. */
export interface ReferenceRecord {
  id: string;
  materialId: string;
  brandId: string;
  discTypeId: string;
  colorId: string;
  /** Milímetros. */
  diameter: number;
  height: number;
  /** Stock mínimo opcional; el aviso vive solo en la app. */
  minStock: number | null;
  /** Código del catálogo del proveedor, opcional. */
  code: string | null;
  active: boolean;
}

/** La combinación que identifica una referencia (no cambia después de crearla). */
export type ReferenceIdentity = Pick<
  ReferenceRecord,
  'materialId' | 'brandId' | 'discTypeId' | 'colorId' | 'diameter' | 'height'
>;
