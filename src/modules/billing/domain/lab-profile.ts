/** Datos de VANTIA que salen arriba y abajo de los papeles. Los escribe Camila. */
export interface LabProfile {
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  /** Nota al pie de la factura del cliente. */
  footerNote: string | null;
  /** Llave o cuenta a la que transfieren los clientes. No sale en los papeles. */
  transferKey: string | null;
}

/** Imágenes que sube Camila. */
export type LabImage = 'logo' | 'transferQr';

/** Mientras Camila no escriba otros: los mismos textos que hoy imprime el script, sin contacto. */
export const DEFAULT_LAB_PROFILE: LabProfile = {
  name: 'VANTIA',
  phone: null,
  email: null,
  address: null,
  footerNote:
    'Si el caso enviado no se puede procesar después de su análisis, el costo del servicio será de $60.000.',
  transferKey: null,
};

const clean = (text: string | null) =>
  text?.trim().replace(/\s+/g, ' ') || null;

/** Sin espacios de más; un dato vacío queda en null y no sale en el papel. */
export const normalizeLabProfile = (profile: LabProfile): LabProfile => ({
  name: clean(profile.name) ?? DEFAULT_LAB_PROFILE.name,
  phone: clean(profile.phone),
  email: clean(profile.email),
  address: clean(profile.address),
  footerNote: clean(profile.footerNote),
  transferKey: clean(profile.transferKey),
});
