import type { MailMessage } from './mailer.js';

export const escapeHtml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export interface MailContent {
  to: string;
  subject: string;
  paragraphs: string[];
  button: { label: string; url: string };
  /** Letra pequeña al final. */
  footnote: string;
}

/** El marco de todos los correos. Los estilos van en línea porque muchos lectores quitan el resto. */
export const mailPage = (body: string) =>
  `<div style="background:#08080A;padding:32px 16px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#ffffff"><div style="max-width:480px;margin:0 auto"><p style="margin:0 0 24px;font-size:20px;font-weight:bold;color:#D49E2E">VANTIA</p>${body}</div></div>`;

/** Un correo con un solo botón, en texto y en HTML. */
export function buttonMail(content: MailContent): MailMessage {
  const { to, subject, paragraphs, button, footnote } = content;
  const body = paragraphs
    .map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`)
    .join('');
  return {
    to,
    subject,
    text: [
      ...paragraphs,
      `${button.label}: ${button.url}`,
      footnote,
      'VANTIA · Laboratorio Dental Digital',
    ].join('\n\n'),
    html: mailPage(
      `${body}<p style="margin:24px 0"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#D49E2E;color:#111111;padding:14px 28px;border-radius:30px;text-decoration:none;font-weight:bold">${escapeHtml(button.label)}</a></p><p style="margin:0;font-size:13px;color:#a9a9b2">${escapeHtml(footnote)}</p>`,
    ),
  };
}
