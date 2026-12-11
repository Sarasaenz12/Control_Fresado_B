import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { PasswordHasher } from '../../../common/security/password-hasher.js';
import { wouldLeaveNoActiveAdmin } from '../domain/last-admin.js';
import {
  toUserView,
  type Role,
  type UserRecord,
  type UserView,
} from '../domain/user.js';
import { UserRepository } from './user-repository.js';

export interface CreateUserInput {
  email: string;
  name: string;
  role: Role;
  password: string;
}

export interface UpdateUserInput {
  name?: string;
  role?: Role;
  active?: boolean;
}

/**
 * Administración de usuarios (solo ADMIN, lo exige el controlador).
 * No existe «eliminar»: desactivar conserva al usuario para que el historial siga mostrando quién hizo cada acción.
 */
export class UsersService {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async list(): Promise<UserView[]> {
    const all = await this.users.list();
    return all.sort((a, b) => a.name.localeCompare(b.name)).map(toUserView);
  }

  async get(id: string): Promise<UserView> {
    return toUserView(await this.require(id));
  }

  async create(input: CreateUserInput): Promise<UserView> {
    const email = input.email.trim().toLowerCase();
    if (await this.users.findByEmail(email)) {
      throw new Conflict('Ya existe un usuario con ese correo.', 'EMAIL_TAKEN');
    }
    const created = await this.users.create({
      email,
      name: input.name.trim(),
      role: input.role,
      passwordHash: await this.hasher.hash(input.password),
    });
    return toUserView(created);
  }

  async update(id: string, patch: UpdateUserInput): Promise<UserView> {
    const current = await this.require(id);
    const others = await this.users.countActiveAdmins(id);
    if (wouldLeaveNoActiveAdmin(current, patch, others)) {
      throw new BusinessRuleViolation(
        'Debe quedar al menos un administrador activo.',
        'LAST_ADMIN',
      );
    }
    const changes = {
      ...(patch.name !== undefined && { name: patch.name.trim() }),
      ...(patch.role !== undefined && { role: patch.role }),
      ...(patch.active !== undefined && { active: patch.active }),
    };
    return toUserView(await this.users.update(id, changes));
  }

  async setPassword(id: string, password: string): Promise<void> {
    await this.require(id);
    await this.users.update(id, {
      passwordHash: await this.hasher.hash(password),
    });
  }

  private async require(id: string): Promise<UserRecord> {
    const user = await this.users.findById(id);
    if (!user) throw new NotFound('El usuario no existe.', 'USER_NOT_FOUND');
    return user;
  }
}
