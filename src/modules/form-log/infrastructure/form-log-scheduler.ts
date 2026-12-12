import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { FormLogService } from '../application/form-log.service.js';

/**
 * Envía lo pendiente cada cierto tiempo, en segundo plano. Un fallo (Google caído, configuración que falta) se
 * registra y la app sigue como si nada: la operación de Camila y Edgar nunca espera ni falla por la hoja. No se
 * solapa con la corrida anterior. `intervalSeconds = 0` o sin configurar: no arranca (solo a mano).
 */
@Injectable()
export class FormLogScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('FormLog');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly service: FormLogService,
    private readonly intervalSeconds: number,
    private readonly enabled: boolean,
  ) {}

  onModuleInit() {
    if (!this.enabled || this.intervalSeconds <= 0) return;
    this.timer = setInterval(
      () => void this.tick(),
      this.intervalSeconds * 1000,
    );
    // Que el intervalo no impida cerrar el proceso.
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Una pasada; público para probarla sin esperar el reloj. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const summary = await this.service.run();
      if (summary.failed > 0)
        this.logger.warn(
          `Google no respondió: ${summary.failed} filas pendientes.`,
        );
    } catch (error) {
      this.logger.warn(
        `No se pudo enviar a la hoja: ${error instanceof Error ? error.message : 'error'}`,
      );
    } finally {
      this.running = false;
    }
  }
}
