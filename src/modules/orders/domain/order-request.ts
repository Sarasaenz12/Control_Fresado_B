export interface RequestProblem {
  code: string;
  message: string;
}

/** Medio de pago que el cliente eligió al pedir (los dos del formulario). No es un abono. */
export const CHOSEN_METHODS = ['TRANSFER', 'CASH'] as const;
export type ChosenMethod = (typeof CHOSEN_METHODS)[number];

/** Dato de salud: solo lo ven Camila y Leidy, y nunca sale en papeles, reportes ni en la bitácora. */
export interface Patient {
  name: string | null;
  /** Documento de identidad. */
  identification: string | null;
}

/** Lo que pide el cliente además de los trabajos. */
export interface RequestDetails {
  /** Indicaciones para el laboratorio: también las lee el técnico de la orden. */
  observations: string | null;
  paymentMethod: ChosenMethod | null;
  patient: Patient | null;
}

export const samePatient = (a: Patient | null, b: Patient | null) =>
  a?.name === b?.name && a?.identification === b?.identification;

/** Escribir un paciente (nuevo o distinto) exige declarar que hay autorización; quitarlo o dejarlo igual, no. */
export function findConsentProblem(
  before: Patient | null,
  after: Patient | null,
  consent: boolean,
): RequestProblem | null {
  if (after === null || consent || samePatient(before, after)) return null;
  return {
    code: 'PATIENT_CONSENT_REQUIRED',
    message:
      'Marca que el doctor confirmó la autorización del paciente para guardar sus datos.',
  };
}

/** Largo máximo de las observaciones. */
export const MAX_OBSERVATIONS = 2000;
/** Máximo de archivos de una orden. */
export const MAX_ORDER_FILES = 20;

const ascii = (bytes: Uint8Array, start: number, text: string) =>
  Buffer.from(bytes.subarray(start, start + text.length)).toString('latin1') ===
  text;

/** Un STL de texto empieza por `solid`; uno binario dice cuántos triángulos trae (50 bytes cada uno). */
function isStl(bytes: Uint8Array): boolean {
  if (ascii(bytes, 0, 'solid')) return true;
  if (bytes.length < 84) return false;
  const triangles = Buffer.from(bytes.subarray(80, 84)).readUInt32LE(0);
  return triangles > 0 && bytes.length >= 84 + triangles * 50;
}

const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8;

/** Lo que manda un doctor: escaneos y fotos. El contenido debe ser lo que dice la extensión. */
const FILE_CHECKS: Record<string, (bytes: Uint8Array) => boolean> = {
  stl: isStl,
  ply: (b) => ascii(b, 0, 'ply'),
  obj: () => true, // texto sin firma propia
  zip: (b) => ascii(b, 0, 'PK'),
  pdf: (b) => ascii(b, 0, '%PDF'),
  png: (b) => ascii(b, 1, 'PNG'),
  jpg: isJpeg,
  jpeg: isJpeg,
  webp: (b) => ascii(b, 8, 'WEBP'),
  heic: (b) => ascii(b, 4, 'ftyp'),
};

const extensionOf = (name: string) =>
  /\.([a-z0-9]{1,5})$/i.exec(name)?.[1].toLowerCase() ?? '';

export function findOrderFileProblem(
  file: { name: string; bytes: Uint8Array },
  maxBytes: number,
): RequestProblem | null {
  if (file.bytes.length === 0)
    return { code: 'ORDER_FILE_EMPTY', message: 'El archivo está vacío.' };
  if (file.bytes.length > maxBytes) {
    return {
      code: 'ORDER_FILE_TOO_LARGE',
      message: `El archivo supera el máximo de ${Math.floor(maxBytes / 1024 / 1024)} MB.`,
    };
  }
  const check = Object.hasOwn(FILE_CHECKS, extensionOf(file.name))
    ? FILE_CHECKS[extensionOf(file.name)]
    : null;
  if (!check) {
    return {
      code: 'ORDER_FILE_TYPE_INVALID',
      message:
        'Se aceptan STL, PLY, OBJ, ZIP, PDF y fotos (JPG, PNG, WEBP, HEIC).',
    };
  }
  return check(file.bytes)
    ? null
    : {
        code: 'ORDER_FILE_DAMAGED',
        message:
          'El archivo está dañado o incompleto. Pide que lo envíen otra vez.',
      };
}

/** Nombre para el técnico: el original a veces dice quién es el paciente. */
export const neutralFileName = (
  orderNumber: string,
  position: number,
  name: string,
) => `${orderNumber}-archivo-${position}.${extensionOf(name)}`;
