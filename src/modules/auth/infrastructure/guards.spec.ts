import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  Forbidden,
  Unauthenticated,
} from '../../../common/errors/domain-error.js';
import { Public, Roles } from '../../../common/security/access-control.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { RolesGuard } from './roles.guard.js';
import {
  TokenService,
  type AccessClaims,
} from '../application/token-service.js';

/** Token falso: 'good-admin' y 'good-tech' son válidos; cualquier otra cosa no. */
class FakeTokens extends TokenService {
  issueAccess = () => Promise.reject(new Error('unused'));
  issueRefresh = () => Promise.reject(new Error('unused'));
  verifyRefresh = () => Promise.reject(new Error('unused'));
  verifyAccess(token: string): Promise<AccessClaims> {
    if (token === 'good-admin')
      return Promise.resolve({ userId: 'a', role: 'ADMIN' });
    if (token === 'good-tech')
      return Promise.resolve({ userId: 't', role: 'TECHNICIAN' });
    return Promise.reject(new Unauthenticated());
  }
}

/** Rutas de ejemplo con cada anotación posible. */
class Routes {
  @Public() open() {}
  @Roles('ADMIN', 'TECHNICIAN') anyRole() {}
  @Roles('ADMIN') adminOnly() {}
  unannotated() {}
}

function contextFor(handler: () => void, request: object) {
  return {
    getHandler: () => handler,
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const handler = (name: keyof Routes) => Routes.prototype[name];

describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard(new FakeTokens(), new Reflector());

  it('lets public routes through without a token', async () => {
    await expect(
      guard.canActivate(contextFor(handler('open'), { headers: {} })),
    ).resolves.toBe(true);
  });

  it('rejects a protected route without credentials', async () => {
    await expect(
      guard.canActivate(contextFor(handler('adminOnly'), { headers: {} })),
    ).rejects.toBeInstanceOf(Unauthenticated);
  });

  it.each(['good-admin', 'Basic good-admin', 'Bearer', 'Bearer bad-token'])(
    'rejects the malformed or invalid header %j',
    async (header) => {
      await expect(
        guard.canActivate(
          contextFor(handler('adminOnly'), {
            headers: { authorization: header },
          }),
        ),
      ).rejects.toBeInstanceOf(Unauthenticated);
    },
  );

  it('accepts a valid bearer token and attaches the user to the request', async () => {
    const request: { headers: object; user?: AccessClaims } = {
      headers: { authorization: 'Bearer good-tech' },
    };
    await expect(
      guard.canActivate(contextFor(handler('anyRole'), request)),
    ).resolves.toBe(true);
    expect(request.user).toEqual({ userId: 't', role: 'TECHNICIAN' });
  });
});

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());
  const as = (role: AccessClaims['role'] | undefined) =>
    role ? { user: { userId: 'x', role } } : {};

  it('lets public routes through', () => {
    expect(guard.canActivate(contextFor(handler('open'), as(undefined)))).toBe(
      true,
    );
  });

  it('allows the roles listed in @Roles', () => {
    expect(
      guard.canActivate(contextFor(handler('anyRole'), as('TECHNICIAN'))),
    ).toBe(true);
    expect(
      guard.canActivate(contextFor(handler('adminOnly'), as('ADMIN'))),
    ).toBe(true);
  });

  it('forbids a role that is not listed', () => {
    expect(() =>
      guard.canActivate(contextFor(handler('adminOnly'), as('TECHNICIAN'))),
    ).toThrow(Forbidden);
  });

  it('is admin-only by default when a route has no @Roles', () => {
    expect(
      guard.canActivate(contextFor(handler('unannotated'), as('ADMIN'))),
    ).toBe(true);
    expect(() =>
      guard.canActivate(contextFor(handler('unannotated'), as('TECHNICIAN'))),
    ).toThrow(Forbidden);
  });

  it('asks to log in when there is no authenticated user', () => {
    expect(() =>
      guard.canActivate(contextFor(handler('adminOnly'), as(undefined))),
    ).toThrow(Unauthenticated);
  });
});
