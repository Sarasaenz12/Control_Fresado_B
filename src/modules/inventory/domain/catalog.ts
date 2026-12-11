/**
 * Listas administrables: alimentan las referencias de disco (material, marca, tipo, color)
 * y los ingresos (proveedor). Diámetro y altura no son catálogo: son números.
 */
export const CATALOG_KINDS = [
  'MATERIAL',
  'BRAND',
  'DISC_TYPE',
  'COLOR',
  'SUPPLIER',
] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

export interface CatalogItem {
  id: string;
  kind: CatalogKind;
  name: string;
  /** Clave de unicidad: mismo nombre sin importar mayúsculas, tildes ni espacios. */
  key: string;
  active: boolean;
}

/** Limpia el nombre (espacios) y calcula su clave. Los colores se guardan siempre en mayúscula (A2, B1…). */
export function normalizeCatalogName(kind: CatalogKind, raw: string) {
  const collapsed = raw.trim().replace(/\s+/g, ' ');
  const name = kind === 'COLOR' ? collapsed.toUpperCase() : collapsed;
  const key = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
  return { name, key };
}
