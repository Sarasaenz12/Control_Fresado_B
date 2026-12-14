import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { PasswordHasher } from '../../common/security/password-hasher.js';
import type { Env } from '../../config/env.js';
import { UsersLookup, UserSessions, UsersModule } from '../users/index.js';
import { AuthService } from './application/auth.service.js';
import { TokenService } from './application/token-service.js';
import { AuthController } from './auth.controller.js';
import { LoginThrottle } from './domain/login-throttle.js';
import { JoseTokenService } from './infrastructure/jose-token.service.js';
import { JwtAuthGuard } from './infrastructure/jwt-auth.guard.js';
import { RolesGuard } from './infrastructure/roles.guard.js';

/** Bloqueo tras 5 fallos seguidos durante 15 minutos. */
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;

/** Módulo Auth. Su API pública es lo que exporta `index.ts`; el resto es interno. */
@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    {
      provide: TokenService,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new JoseTokenService({
          accessSecret: config.get('JWT_ACCESS_SECRET'),
          refreshSecret: config.get('JWT_REFRESH_SECRET'),
          accessTtlSeconds: config.get('ACCESS_TOKEN_TTL_SECONDS'),
          refreshTtlSeconds: config.get('REFRESH_TOKEN_TTL_SECONDS'),
        }),
    },
    {
      provide: LoginThrottle,
      useFactory: () =>
        new LoginThrottle({ maxFailures: MAX_FAILURES, lockMs: LOCK_MS }),
    },
    {
      provide: AuthService,
      inject: [
        UsersLookup,
        PasswordHasher,
        TokenService,
        LoginThrottle,
        UserSessions,
        ConfigService,
      ],
      useFactory: (
        users: UsersLookup,
        hasher: PasswordHasher,
        tokens: TokenService,
        throttle: LoginThrottle,
        sessions: UserSessions,
        config: ConfigService<Env, true>,
      ) =>
        new AuthService(
          users,
          hasher,
          tokens,
          throttle,
          sessions,
          config.get('REFRESH_TOKEN_TTL_SECONDS'),
        ),
    },
    // Guards globales, en este orden: primero sesión (401), después rol (403).
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [TokenService],
})
export class AuthModule {}
