import { Injectable } from '@nestjs/common';
import { UsersLookup } from '../../users/index.js';
import { UserDirectory } from '../application/user-directory.js';

/** Adaptador: consulta usuarios por la API pública del módulo users (no toca su tabla). */
@Injectable()
export class UsersDirectory extends UserDirectory {
  constructor(private readonly users: UsersLookup) {
    super();
  }

  async findById(id: string) {
    const user = await this.users.findById(id);
    return user
      ? { id: user.id, name: user.name, role: user.role, active: user.active }
      : null;
  }
}
