import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { escapeHtml } from './mail-layout.js';
import { Mailer, type MailMessage } from './mailer.js';

/** Solo para desarrollo: en vez de enviar, deja cada correo como una página en una carpeta de este computador. */
export class OutboxMailer extends Mailer {
  constructor(
    private readonly dir: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    super();
  }

  async send({ to, subject, html }: MailMessage) {
    await mkdir(this.dir, { recursive: true });
    const stamp = this.now().toISOString().replace(/[:.]/g, '-');
    const file = join(
      resolve(this.dir),
      `${stamp}-${randomUUID().slice(0, 8)}.html`,
    );
    const header = `<!doctype html><meta charset="utf-8"><p>Para: ${escapeHtml(to)}<br>Asunto: ${escapeHtml(subject)}</p><hr>`;
    await writeFile(file, header + html, 'utf8');
  }
}
