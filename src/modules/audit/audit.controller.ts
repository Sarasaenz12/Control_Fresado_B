import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditService } from './application/audit.service.js';
import { auditQuerySchema, type AuditQueryDto } from './dto/audit.dto.js';

/** Consulta de la bitácora: solo Camila (sin `@Roles` es ADMIN). No hay rutas para escribir, editar ni borrar. */
@ApiTags('audit')
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @ApiOperation({
    summary:
      'Bitácora de auditoría, filtrable por usuario, acción, registro y días (hora del laboratorio). Más recientes primero',
  })
  list(@Query({ schema: auditQuerySchema }) query: AuditQueryDto) {
    return this.audit.list(query);
  }
}
