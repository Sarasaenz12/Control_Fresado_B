import { Injectable } from '@nestjs/common';
import { UsersLookup } from '../../users/index.js';
import { UserDirectory } from '../application/ports.js';

/** Adaptador: consulta usuarios por la API pública del módulo users (no toca su tabla). */
@Injectable()
export class UsersDirectory extends UserDirectory {
  constructor(private readonly users: UsersLookup) {
    super();
  }

  async names(ids: string[]) {
    const found = await Promise.all(ids.map((id) => this.users.findById(id)));
    return new Map(found.flatMap((u) => (u ? [[u.id, u.name] as const] : [])));
  }
}
