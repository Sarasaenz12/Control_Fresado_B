import { UserDirectory, type DirectoryUser } from '../user-directory.js';

export class InMemoryUsers extends UserDirectory {
  constructor(private readonly users: DirectoryUser[]) {
    super();
  }
  findById(id: string) {
    return Promise.resolve(this.users.find((u) => u.id === id) ?? null);
  }
}
