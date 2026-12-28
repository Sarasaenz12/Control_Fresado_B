import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Mailer } from '../../common/mail/mailer.js';
import {
  LOGIN_LOCK,
  LoginThrottle,
} from '../../common/security/login-throttle.js';
import { PasswordHasher } from '../../common/security/password-hasher.js';
import type { Env } from '../../config/env.js';
import { ClientsModule, ClientsRegistry } from '../clients/index.js';
import { AccountEmailsService } from './application/account-emails.service.js';
import { ClientAccountRepository } from './application/client-account-repository.js';
import { ClientAuthService } from './application/client-auth.service.js';
import { ClientProfiles } from './application/client-profiles.js';
import { ClientSessions } from './application/client-sessions.js';
import { ClientTokenService } from './application/client-token-service.js';
import { EmailLinks } from './application/email-links.js';
import { ClientAccountsController } from './client-accounts.controller.js';
import { PrismaEmailLinks } from './infrastructure/prisma-email-links.js';
import { JoseClientTokenService } from './infrastructure/jose-client-token.service.js';
import { PrismaClientAccountRepository } from './infrastructure/prisma-client-account-repository.js';
import { PrismaClientSessions } from './infrastructure/prisma-client-sessions.js';

/** Módulo ClientAccounts: la cuenta con la que un cliente entra al catálogo. */
@Module({
  imports: [ClientsModule],
  controllers: [ClientAccountsController],
  // Lo que usa `@ClientOnly()` en las rutas de otros módulos, y de quién es la cuenta.
  exports: [ClientProfiles, ClientTokenService],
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
          refreshTtlSeconds: config.get('CLIENT_SESSION_TTL_SECONDS'),
        }),
    },
    { provide: EmailLinks, useClass: PrismaEmailLinks },
    // Contador propio, aparte del de los trabajadores; lo comparten entrar y cambiar la contraseña.
    { provide: LoginThrottle, useFactory: () => new LoginThrottle(LOGIN_LOCK) },
    {
      provide: ClientProfiles,
      inject: [ClientAccountRepository, ClientsRegistry],
      useFactory: (
        accounts: ClientAccountRepository,
        clients: ClientsRegistry,
      ) => new ClientProfiles(accounts, clients),
    },
    {
      provide: ClientAuthService,
      inject: [
        ClientAccountRepository,
        ClientSessions,
        ClientProfiles,
        PasswordHasher,
        ClientTokenService,
        LoginThrottle,
        ConfigService,
      ],
      useFactory: (
        accounts: ClientAccountRepository,
        sessions: ClientSessions,
        profiles: ClientProfiles,
        hasher: PasswordHasher,
        tokens: ClientTokenService,
        throttle: LoginThrottle,
        config: ConfigService<Env, true>,
      ) =>
        new ClientAuthService(
          accounts,
          sessions,
          profiles,
          hasher,
          tokens,
          throttle,
          config.get('CLIENT_SESSION_TTL_SECONDS'),
        ),
    },
    {
      provide: AccountEmailsService,
      inject: [
        ClientAccountRepository,
        ClientProfiles,
        ClientSessions,
        EmailLinks,
        Mailer,
        PasswordHasher,
        LoginThrottle,
        ConfigService,
      ],
      useFactory: (
        accounts: ClientAccountRepository,
        profiles: ClientProfiles,
        sessions: ClientSessions,
        links: EmailLinks,
        mailer: Mailer,
        hasher: PasswordHasher,
        throttle: LoginThrottle,
        config: ConfigService<Env, true>,
      ) =>
        new AccountEmailsService(
          accounts,
          profiles,
          sessions,
          links,
          mailer,
          hasher,
          throttle,
          config.get('PORTAL_URL'),
        ),
    },
  ],
})
export class ClientAccountsModule {}
