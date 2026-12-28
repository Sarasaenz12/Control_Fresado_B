/** Quien pide a VANTIA. DENTAL_TECHNICIAN = técnico-cliente, que compra; no es el técnico del laboratorio. */
export const CLIENT_TYPES = ['DOCTOR', 'DENTAL_TECHNICIAN'] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];

/** Lo que se sabe del cliente; nulo = no se sabe (nunca se inventa). */
export interface ClientData {
  name: string;
  type: ClientType;
  rethus: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
}

/** Ficha guardada. */
export interface ClientRecord extends ClientData {
  id: string;
  /** Lo asigna Vantia al crear la ficha y no cambia, ni al reclasificar al cliente. Es lo que ve el técnico. */
  code: string;
  /** Apagado: no se puede elegir en órdenes nuevas; las que ya tiene se conservan. */
  active: boolean;
}

const CODE_PREFIX: Record<ClientType, string> = {
  DOCTOR: 'CD',
  DENTAL_TECHNICIAN: 'CT',
};

/** El código que sigue en la cuenta de ese tipo (`CD001`, `CT001`). No llena huecos: un código no se reutiliza. */
export function nextClientCode(type: ClientType, codes: string[]): string {
  const prefix = CODE_PREFIX[type];
  const last = codes
    .filter((code) => code.startsWith(prefix))
    .reduce((max, code) => Math.max(max, Number(code.slice(2))), 0);
  return prefix + String(last + 1).padStart(3, '0');
}

/** Mínimo de dígitos del ReTHUS: el mismo que pide la página de acceso actual. No se comprueba contra el registro. */
const MIN_RETHUS_DIGITS = 7;

const clean = (text: string) => text.trim().replace(/\s+/g, ' ');
const cleanOptional = (text: string | null) => clean(text ?? '') || null;

/** Deja los datos como se guardan. Un ReTHUS sin dígitos queda vacío (`''`) para que `findClientProblem` lo rechace. */
export const normalizeClient = (data: ClientData): ClientData => ({
  name: clean(data.name),
  type: data.type,
  rethus: cleanOptional(data.rethus)?.replace(/\D/g, '') ?? null,
  address: cleanOptional(data.address),
  phone: cleanOptional(data.phone),
  email: cleanOptional(data.email)?.toLowerCase() ?? null,
});

/** Regla de Sara: quien tiene ReTHUS es doctor. Camila puede no saberlo todavía, así que al doctor no se le exige. */
export function findClientProblem({ type, rethus }: ClientData) {
  if (rethus === null) return null;
  if (type !== 'DOCTOR') {
    return {
      message:
        'Quien tiene ReTHUS es doctor: cambia el tipo o quita el ReTHUS.',
      code: 'CLIENT_RETHUS_NOT_ALLOWED',
    };
  }
  return rethus.length < MIN_RETHUS_DIGITS
    ? {
        message: `El ReTHUS tiene al menos ${MIN_RETHUS_DIGITS} dígitos.`,
        code: 'CLIENT_RETHUS_INVALID',
      }
    : null;
}
