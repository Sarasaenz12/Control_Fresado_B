import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { rateLimitConfig } from './common/security/rate-limit.js';
import { SecurityModule } from './common/security/security.module.js';
import { MailModule } from './common/mail/mail.module.js';
import { validateEnv, type Env } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuditModule } from './modules/audit/index.js';
import { AuthModule } from './modules/auth/index.js';
import { DiscsModule } from './modules/discs/index.js';
import { HealthModule } from './modules/health/index.js';
import { ImportModule } from './modules/import/index.js';
import { InventoryModule } from './modules/inventory/index.js';
import { ChartsModule } from './modules/charts/index.js';
import { FormLogModule } from './modules/form-log/form-log.module.js';
import { OrdersModule } from './modules/orders/index.js';
import { OrderTrackingModule } from './modules/order-tracking/index.js';
import { BillingModule } from './modules/billing/index.js';
import { PaymentsModule } from './modules/payments/index.js';
import { ProductionModule } from './modules/production/index.js';
import { ClientsModule } from './modules/clients/index.js';
import { ClientAccountsModule } from './modules/client-accounts/index.js';
import { CatalogModule } from './modules/catalog/index.js';
import { ClientOrdersModule } from './modules/client-orders/index.js';
import { ProductsModule } from './modules/products/index.js';
import { ReportsModule } from './modules/reports/index.js';
import { UsersModule } from './modules/users/index.js';
import { VerificationModule } from './modules/verification/index.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Límite de peticiones por IP (general y estricto en la sesión). Se configura por entorno.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        rateLimitConfig({
          general: config.get('RATE_LIMIT_PER_MINUTE'),
          auth: config.get('AUTH_RATE_LIMIT_PER_MINUTE'),
        }),
    }),
    PrismaModule,
    SecurityModule,
    MailModule,
    // Módulos de negocio (monolito modular): ver docs/arquitectura.md
    AuthModule,
    UsersModule,
    InventoryModule,
    DiscsModule,
    OrdersModule,
    ImportModule,
    VerificationModule,
    ProductionModule,
    OrderTrackingModule,
    PaymentsModule,
    BillingModule,
    FormLogModule,
    ClientsModule,
    ClientAccountsModule,
    ProductsModule,
    CatalogModule,
    ClientOrdersModule,
    AuditModule,
    ReportsModule,
    ChartsModule,
    HealthModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
