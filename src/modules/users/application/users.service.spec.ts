import {
  BusinessRuleViolation,
  Conflict,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { BcryptPasswordHasher } from '../../../common/security/password-hasher.js';
import type { UserRecord } from '../domain/user.js';
import { UserRepository, type NewUser } from './user-repository.js';
import { UsersService } from './users.service.js';

/** Repositorio en memoria: es lo único que se simula (la base de datos). */
class InMemoryUserRepository extends UserRepository {
  private nextId = 1;
  readonly rows: UserRecord[] = [];

  findByEmail(email: string) {
    return Promise.resolve(this.rows.find((u) => u.email === email) ?? null);
  }
  findById(id: string) {
    return Promise.resolve(this.rows.find((u) => u.id === id) ?? null);
  }
  list() {
    return Promise.resolve([...this.rows]);
  }
  create(data: NewUser) {
    const user: UserRecord = {
      ...data,
      id: `u${this.nextId++}`,
      active: true,
      createdAt: new Date(0),
    };
    this.rows.push(user);
    return Promise.resolve(user);
  }
  update(id: string, patch: Partial<Omit<UserRecord, 'id'>>) {
    const user = this.rows.find((u) => u.id === id)!;
    Object.assign(user, patch);
    return Promise.resolve(user);
  }
  countActiveAdmins(exceptId: string) {
    return Promise.resolve(
      this.rows.filter(
        (u) => u.role === 'ADMIN' && u.active && u.id !== exceptId,
      ).length,
    );
  }
}

const hasher = new BcryptPasswordHasher(4);
const camila = {
  email: 'camila@vantia.lab',
  name: 'Camila',
  role: 'ADMIN' as const,
  password: 'long-enough-pass',
};
const edgar = {
  email: 'edgar@vantia.lab',
  name: 'Edgar',
  role: 'TECHNICIAN' as const,
  password: 'long-enough-pass',
};

function setup() {
  const repo = new InMemoryUserRepository();
  return { repo, service: new UsersService(repo, hasher) };
}

describe('UsersService.create', () => {
  it('stores a hash, never the password, and returns a view without it', async () => {
    const { service, repo } = setup();
    const view = await service.create(camila);
    expect(view).toMatchObject({
      email: 'camila@vantia.lab',
      role: 'ADMIN',
      active: true,
    });
    expect(view).not.toHaveProperty('passwordHash');
    expect(repo.rows[0].passwordHash).not.toContain('long-enough-pass');
    await expect(
      hasher.verify('long-enough-pass', repo.rows[0].passwordHash),
    ).resolves.toBe(true);
  });

  it('normalizes the email to lower case', async () => {
    const { service } = setup();
    expect(
      (await service.create({ ...camila, email: '  Camila@Vantia.LAB ' }))
        .email,
    ).toBe('camila@vantia.lab');
  });

  it('refuses a repeated email, ignoring letter case', async () => {
    const { service } = setup();
    await service.create(camila);
    const error = await service
      .create({ ...edgar, email: 'CAMILA@vantia.lab' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Conflict);
    expect(error).toMatchObject({ code: 'EMAIL_TAKEN' });
  });
});

describe('UsersService.get / list', () => {
  it('finds a user and lists everyone ordered by name', async () => {
    const { service } = setup();
    const edgarView = await service.create(edgar);
    await service.create(camila);
    expect(await service.get(edgarView.id)).toMatchObject({
      email: 'edgar@vantia.lab',
    });
    expect((await service.list()).map((u) => u.name)).toEqual([
      'Camila',
      'Edgar',
    ]);
  });

  it('reports an unknown user as not found', async () => {
    const { service } = setup();
    await expect(service.get('nope')).rejects.toBeInstanceOf(NotFound);
  });
});

describe('UsersService.update', () => {
  it('edits the name and role', async () => {
    const { service } = setup();
    await service.create(camila);
    const e = await service.create(edgar);
    const updated = await service.update(e.id, {
      name: 'Edgar R.',
      role: 'ADMIN',
    });
    expect(updated).toMatchObject({ name: 'Edgar R.', role: 'ADMIN' });
  });

  it('deactivates and reactivates instead of deleting', async () => {
    const { service, repo } = setup();
    await service.create(camila);
    const e = await service.create(edgar);
    expect((await service.update(e.id, { active: false })).active).toBe(false);
    expect(repo.rows).toHaveLength(2); // sigue existiendo: el historial conserva su autor
    expect((await service.update(e.id, { active: true })).active).toBe(true);
  });

  it('refuses to deactivate or demote the only active admin', async () => {
    const { service } = setup();
    const c = await service.create(camila);
    for (const patch of [{ active: false }, { role: 'TECHNICIAN' as const }]) {
      const error = await service.update(c.id, patch).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BusinessRuleViolation);
      expect(error).toMatchObject({ code: 'LAST_ADMIN' });
    }
  });

  it('allows it once there is another active admin', async () => {
    const { service } = setup();
    const c = await service.create(camila);
    await service.create({ ...edgar, role: 'ADMIN' });
    expect((await service.update(c.id, { active: false })).active).toBe(false);
  });

  it('reports an unknown user as not found', async () => {
    const { service } = setup();
    await expect(service.update('nope', { name: 'X' })).rejects.toBeInstanceOf(
      NotFound,
    );
  });
});

describe('UsersService.setPassword', () => {
  it('replaces the hash so only the new password works', async () => {
    const { service, repo } = setup();
    const c = await service.create(camila);
    await service.setPassword(c.id, 'a-brand-new-password');
    await expect(
      hasher.verify('a-brand-new-password', repo.rows[0].passwordHash),
    ).resolves.toBe(true);
    await expect(
      hasher.verify('long-enough-pass', repo.rows[0].passwordHash),
    ).resolves.toBe(false);
  });

  it('reports an unknown user as not found', async () => {
    const { service } = setup();
    await expect(
      service.setPassword('nope', 'a-brand-new-password'),
    ).rejects.toBeInstanceOf(NotFound);
  });
});
