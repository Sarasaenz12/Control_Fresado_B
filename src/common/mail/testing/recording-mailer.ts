import { Mailer, type MailMessage } from '../mailer.js';

/** Guarda lo que se habría enviado, para las pruebas. */
export class RecordingMailer extends Mailer {
  readonly sent: MailMessage[] = [];

  send(message: MailMessage) {
    this.sent.push(message);
    return Promise.resolve();
  }

  /** El código del enlace del último correo. */
  lastToken() {
    return /#\/[a-z-]+\/([\w-]+)/.exec(this.sent.at(-1)!.text)![1]!;
  }
}
