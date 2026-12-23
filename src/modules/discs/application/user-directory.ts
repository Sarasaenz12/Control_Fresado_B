import type { Role } from '../../../common/security/role.js';

/** Lo mínimo que discos necesita saber de una persona para entregarle un disco. */
export interface DirectoryUser {
  id: string;
  name: string;
  role: Role;
  active: boolean;
}

/** Puerto de consulta de usuarios (el adaptador usa la API pública del módulo users). */
export abstract class UserDirectory {
  abstract findById(id: string): Promise<DirectoryUser | null>;
}
