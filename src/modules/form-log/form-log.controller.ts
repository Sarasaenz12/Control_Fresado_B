import { Controller, Get, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { FormLogService } from './application/form-log.service.js';

/** Salida a la hoja «Control de discos»: solo Camila (sin `@Roles` es ADMIN). */
@ApiTags('form-log')
@Controller('form-log')
export class FormLogController {
  constructor(private readonly formLog: FormLogService) {}

  @Post('run')
  @ApiOperation({
    summary:
      'Encola los fresados verificados nuevos y envía lo pendiente a la hoja. Idempotente: se puede repetir',
  })
  run() {
    return this.formLog.run();
  }

  @Get('status')
  @ApiOperation({
    summary:
      'Cuántas filas esperan, cuántas se enviaron, la más antigua pendiente y el último error',
  })
  status() {
    return this.formLog.status();
  }
}
