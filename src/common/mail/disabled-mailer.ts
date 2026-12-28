import { Logger } from '@nestjs/common';
import { Mailer } from './mailer.js';

/** En producción mientras no haya proveedor: no envía ni guarda nada, y lo avisa sin decir a quién iba. */
export class DisabledMailer extends Mailer {
  private readonly logger = new Logger(DisabledMailer.name);

  send() {
    this.logger.error('Correo sin enviar: no hay proveedor configurado.');
    return Promise.resolve();
  }
}
