import type { UserRecord } from '../domain/user.js';
import type { TechniciansLookup } from './technicians-lookup.js';
import { UsersLookup } from './users-lookup.js';

export type NewUser = Pick<
  UserRecord,
  'email' | 'name' | 'role' | 'passwordHash'
>;

/** Puerto de persistencia de usuarios (lo implementa Prisma; las pruebas usan uno en memoria). */
export abstract class UserRepository
  extends UsersLookup
  implements TechniciansLookup
{
  async activeTechnicians() {
    return (await this.list())
      .filter((u) => u.active && u.role === 'TECHNICIAN')
      .map(({ id, name }) => ({ id, name }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }),
      );
  }

  async nameOf(userId: string) {
    return (await this.findById(userId))?.name ?? null;
  }

  abstract list(): Promise<UserRecord[]>;
  abstract create(data: NewUser): Promise<UserRecord>;
  abstract update(
    id: string,
    patch: Partial<Omit<UserRecord, 'id'>>,
  ): Promise<UserRecord>;
  /** ADMIN activos sin contar a `exceptId`. */
  abstract countActiveAdmins(exceptId: string): Promise<number>;
}
