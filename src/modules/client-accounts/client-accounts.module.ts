import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  LOGIN_LOCK,
  LoginThrottle,
} from '../../common/security/login-throttle.js';
import { PasswordHasher } from '../../common/security/password-hasher.js';
import type { Env } from '../../config/env.js';
import { ClientsModule, ClientsRegistry } from '../clients/index.js';
import { ClientAccountRepository } from './application/client-account-repository.js';
import { ClientAuthService } from './application/client-auth.service.js';
import { ClientSessions } from './application/client-sessions.js';
import { ClientTokenService } from './application/client-token-service.js';
import { ClientAccountsController } from './client-accounts.controller.js';
import { JoseClientTokenService } from './infrastructure/jose-client-token.service.js';
import { PrismaClientAccountRepository } from './infrastructure/prisma-client-account-repository.js';
import { PrismaClientSessions } from './infrastructure/prisma-client-sessions.js';

/** Módulo ClientAccounts: la cuenta con la que un cliente entra al catálogo. */
@Module({
  imports: [ClientsModule],
  controllers: [ClientAccountsController],
  providers: [
    {
      provide: ClientAccountRepository,
      useClass: PrismaClientAccountRepository,
    },
    { provide: ClientSessions, useClass: PrismaClientSessions },
    {
      provide: ClientTokenService,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new JoseClientTokenService({
          accessSecret: config.get('JWT_ACCESS_SECRET'),
          refreshSecret: config.get('JWT_REFRESH_SECRET'),
          accessTtlSeconds: config.get('ACCESS_TOKEN_TTL_SECONDS'),
          refreshTtlSeconds: config.get('REFRESH_TOKEN_TTL_SECONDS'),
        }),
    },
    {
      provide: ClientAuthService,
      inject: [
        ClientAccountRepository,
        ClientSessions,
        ClientsRegistry,
        PasswordHasher,
        ClientTokenService,
        ConfigService,
      ],
      useFactory: (
        accounts: ClientAccountRepository,
        sessions: ClientSessions,
        clients: ClientsRegistry,
        hasher: PasswordHasher,
        tokens: ClientTokenService,
        config: ConfigService<Env, true>,
      ) =>
        new ClientAuthService(
          accounts,
          sessions,
          clients,
          hasher,
          tokens,
          new LoginThrottle(LOGIN_LOCK), // contador propio, aparte del de los trabajadores
          config.get('REFRESH_TOKEN_TTL_SECONDS'),
        ),
    },
  ],
})
export class ClientAccountsModule {}
