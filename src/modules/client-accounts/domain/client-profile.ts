/** Lo que ve de sí mismo el cliente en el catálogo. */
export interface ClientProfile {
  email: string;
  /** Sin confirmar no ve lo que hubiera en una ficha anterior con ese correo. */
  emailVerified: boolean;
  name: string;
  /** Decide su lista de precios. */
  type: 'DOCTOR' | 'DENTAL_TECHNICIAN';
  rethus: string | null;
  address: string | null;
  phone: string | null;
}
