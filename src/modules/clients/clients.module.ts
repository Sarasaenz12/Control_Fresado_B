import { Module } from '@nestjs/common';
import { ClientRepository } from './application/client-repository.js';
import { ClientsLookup } from './application/clients-lookup.js';
import { ClientsRegistry } from './application/clients-registry.js';
import { ClientsService } from './application/clients.service.js';
import { ClientsController } from './clients.controller.js';
import { PrismaClientRepository } from './infrastructure/prisma-client-repository.js';

/** Módulo Clients: quién pide a VANTIA. Su API pública es lo que exporta `index.ts`. */
@Module({
  controllers: [ClientsController],
  exports: [ClientsLookup, ClientsRegistry],
  providers: [
    { provide: ClientRepository, useClass: PrismaClientRepository },
    { provide: ClientsLookup, useExisting: ClientRepository },
    { provide: ClientsRegistry, useExisting: ClientRepository },
    {
      provide: ClientsService,
      inject: [ClientRepository],
      useFactory: (clients: ClientRepository) => new ClientsService(clients),
    },
  ],
})
export class ClientsModule {}
