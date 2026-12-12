import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { SecurityModule } from './common/security/security.module.js';
import { validateEnv } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuditModule } from './modules/audit/index.js';
import { AuthModule } from './modules/auth/index.js';
import { DiscsModule } from './modules/discs/index.js';
import { HealthModule } from './modules/health/index.js';
import { ImportModule } from './modules/import/index.js';
import { InventoryModule } from './modules/inventory/index.js';
import { FormLogModule } from './modules/form-log/form-log.module.js';
import { OrdersModule } from './modules/orders/index.js';
import { ProductionModule } from './modules/production/index.js';
import { ReportsModule } from './modules/reports/index.js';
import { UsersModule } from './modules/users/index.js';
import { VerificationModule } from './modules/verification/index.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    SecurityModule,
    // Módulos de negocio (monolito modular): ver docs/arquitectura.md
    AuthModule,
    UsersModule,
    InventoryModule,
    DiscsModule,
    OrdersModule,
    ImportModule,
    VerificationModule,
    ProductionModule,
    FormLogModule,
    AuditModule,
    ReportsModule,
    HealthModule,
  ],
})
export class AppModule {}
