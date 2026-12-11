import type { UserRecord } from '../domain/user.js';
import { UsersLookup } from './users-lookup.js';

export type NewUser = Pick<
  UserRecord,
  'email' | 'name' | 'role' | 'passwordHash'
>;

/** Puerto de persistencia de usuarios (lo implementa Prisma; las pruebas usan uno en memoria). */
export abstract class UserRepository extends UsersLookup {
  abstract list(): Promise<UserRecord[]>;
  abstract create(data: NewUser): Promise<UserRecord>;
  abstract update(
    id: string,
    patch: Partial<Omit<UserRecord, 'id' | 'createdAt'>>,
  ): Promise<UserRecord>;
  /** ADMIN activos sin contar a `exceptId`. */
  abstract countActiveAdmins(exceptId: string): Promise<number>;
}
