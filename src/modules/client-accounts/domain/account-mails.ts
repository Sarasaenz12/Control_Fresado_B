/** Para qué sirve un enlace enviado por correo. Cada uno sirve una sola vez. */
export type EmailLinkPurpose = 'CONFIRM_EMAIL' | 'RESET_PASSWORD';

const MINUTE = 60_000;
export const LINK_TTL_MS: Record<EmailLinkPurpose, number> = {
  CONFIRM_EMAIL: 24 * 60 * MINUTE,
  RESET_PASSWORD: 60 * MINUTE,
};
/** Entre un correo y el siguiente del mismo tipo: nadie puede llenar de mensajes el buzón de otro. */
export const RESEND_WAIT_MS = MINUTE;

const PATH: Record<EmailLinkPurpose, string> = {
  CONFIRM_EMAIL: 'confirmar',
  RESET_PASSWORD: 'nueva-clave',
};

/** El código va después de `#`: así no llega a los registros del servidor que entrega la página. */
export const linkUrl = (
  portalUrl: string,
  purpose: EmailLinkPurpose,
  token: string,
) => `${portalUrl.replace(/\/+$/, '')}/#/${PATH[purpose]}/${token}`;

/** Lo que dice cada correo. */
export function accountMail(
  purpose: EmailLinkPurpose,
  { to, name, url }: { to: string; name: string; url: string },
) {
  return purpose === 'CONFIRM_EMAIL'
    ? {
        to,
        subject: 'Confirma tu correo en VANTIA',
        paragraphs: [
          `Hola, ${name}.`,
          'Confirma que este correo es tuyo para poder enviar pedidos desde el catálogo.',
        ],
        button: { label: 'Confirmar mi correo', url },
        footnote:
          'El enlace vence en 24 horas. Si no creaste una cuenta en VANTIA, no hagas nada.',
      }
    : {
        to,
        subject: 'Cambia tu contraseña de VANTIA',
        paragraphs: [
          `Hola, ${name}.`,
          'Pediste cambiar tu contraseña del catálogo. Escribe la nueva desde este enlace.',
        ],
        button: { label: 'Cambiar mi contraseña', url },
        footnote:
          'El enlace vence en 1 hora y sirve una sola vez. Si no lo pediste, no hagas nada: tu contraseña sigue igual.',
      };
}
