import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/security/access-control.js';
import { PrismaService } from '../../prisma/prisma.service.js';

@Public()
@ApiTags('health')
// El monitoreo consulta la salud con frecuencia: no cuenta para el límite de peticiones.
@SkipThrottle({ default: true, auth: true })
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /** Liveness: el proceso responde. */
  @Get()
  @ApiOperation({ summary: 'El proceso responde' })
  live() {
    return { status: 'ok' };
  }

  /** Readiness: además de responder, la base de datos contesta. */
  @Get('ready')
  @ApiOperation({ summary: 'El proceso responde y la base de datos contesta' })
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'up' };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
      });
    }
  }
}
