export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * Envío de correos. Los módulos arman su mensaje y lo entregan aquí sin saber quién lo envía: cuando haya dominio se
 * agrega un proveedor en `mail.module.ts` y nada más cambia.
 */
export abstract class Mailer {
  abstract send(message: MailMessage): Promise<void>;
}
