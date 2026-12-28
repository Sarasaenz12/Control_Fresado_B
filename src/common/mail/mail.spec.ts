import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buttonMail } from './mail-layout.js';
import { OutboxMailer } from './outbox-mailer.js';

const mail = buttonMail({
  to: 'a@prueba.test',
  subject: 'Asunto',
  paragraphs: ['Hola, <b>Ana</b>'],
  button: { label: 'Abrir', url: 'https://demo.test/?a=1&b=2' },
  footnote: 'Fin',
});

describe('mail', () => {
  it('never lets what a person wrote become part of the page', () => {
    expect(mail.html).toContain('&lt;b&gt;Ana&lt;/b&gt;');
    expect(mail.html).toContain('href="https://demo.test/?a=1&amp;b=2"');
    expect(mail.text).toContain('https://demo.test/?a=1&b=2');
  });

  it('leaves each message as a file when developing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'vantia-mail-'));
    try {
      const mailer = new OutboxMailer(join(dir, 'outbox'));
      await mailer.send(mail);
      await mailer.send(mail);
      const files = await readdir(join(dir, 'outbox'));
      expect(files).toHaveLength(2);
      expect(await readFile(join(dir, 'outbox', files[0]!), 'utf8')).toContain(
        'Para: a@prueba.test',
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
