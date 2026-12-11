import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuditoriaModule } from './modules/auditoria/index.js';
import { AuthModule } from './modules/auth/index.js';
import { DiscosModule } from './modules/discos/index.js';
import { HealthModule } from './modules/health/index.js';
import { ImportacionModule } from './modules/importacion/index.js';
import { InventarioModule } from './modules/inventario/index.js';
import { OrdenesModule } from './modules/ordenes/index.js';
import { ProduccionModule } from './modules/produccion/index.js';
import { ReportesModule } from './modules/reportes/index.js';
import { UsuariosModule } from './modules/usuarios/index.js';
import { VerificacionModule } from './modules/verificacion/index.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    // Módulos de negocio (monolito modular): ver docs/arquitectura.md
    AuthModule,
    UsuariosModule,
    InventarioModule,
    DiscosModule,
    OrdenesModule,
    ImportacionModule,
    VerificacionModule,
    ProduccionModule,
    AuditoriaModule,
    ReportesModule,
    HealthModule,
  ],
})
export class AppModule {}
