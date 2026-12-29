import { escapeHtml, mailPage } from '../../../common/mail/mail-layout.js';
import type { MailMessage } from '../../../common/mail/mailer.js';
import { longDay, money, type LabProfileView } from '../../billing/index.js';
import type { ChosenMethod, OrderView } from '../../orders/index.js';

export interface OrderMailInput {
  to: string;
  order: OrderView;
  paymentMethod: ChosenMethod | null;
  lab: LabProfileView;
  /** Qué debe hacer o esperar ahora. */
  steps: string[];
  /** Dirección pública de la imagen del QR. */
  qrUrl: string;
}

const priceOf = ({ price }: OrderView['procedures'][number]) =>
  price.amount === null ? 'A cotizar' : money(price.amount);

const contactOf = ({ phone, email }: LabProfileView) =>
  [phone, email].filter(Boolean).join(' · ');

function paymentLines({ order, paymentMethod, lab }: OrderMailInput): string[] {
  if (paymentMethod === 'CASH') {
    return [
      `Pagas en efectivo en la oficina de VANTIA${lab.address ? `: ${lab.address}` : ''}.`,
    ];
  }
  return [
    lab.transferKey
      ? `Transfiere a: ${lab.transferKey}`
      : 'VANTIA te confirma a dónde transferir.',
    `Pon el número de tu orden, ${order.number}, y después sube el comprobante en «Mis pedidos».`,
  ];
}

/** Resumen de lo pedido y cómo pagarlo. Nunca dice quién es el paciente: un correo se reenvía y se lee en cualquier lado. */
export function orderMail(input: OrderMailInput): MailMessage {
  const { to, order, paymentMethod, lab, qrUrl, steps } = input;
  const { pricing } = order;
  const rows: [string, string][] = [
    ...order.procedures.map((work): [string, string] => [
      `${work.price.units} × ${work.workType}`,
      priceOf(work),
    ]),
    ...(pricing.prime > 0
      ? [['Prioridad Prime (+30 %)', money(pricing.prime)] as [string, string]]
      : []),
    ['Total', money(pricing.total)],
  ];
  const intro = [
    `Recibimos tu orden ${order.number}.`,
    `Entrega estimada: ${longDay(order.dueDate)}.`,
  ];
  const notes = [
    ...steps,
    ...(pricing.toQuote > 0
      ? ['Lo que dice «A cotizar» no está sumado: VANTIA te confirma su valor.']
      : []),
    ...paymentLines(input),
  ];
  const contact = contactOf(lab);
  const footnote = `Si necesitas cambiar o cancelar algo, escríbele a VANTIA${contact ? `: ${contact}` : ''}.`;

  const p = (text: string) =>
    `<p style="margin:0 0 16px">${escapeHtml(text)}</p>`;
  const cell = 'padding:8px 0;border-bottom:1px solid #2a2a30';
  const table = rows
    .map(
      ([label, value]) =>
        `<tr><td style="${cell}">${escapeHtml(label)}</td><td style="${cell};text-align:right;white-space:nowrap">${escapeHtml(value)}</td></tr>`,
    )
    .join('');
  const qr =
    paymentMethod === 'TRANSFER' && lab.hasTransferQr
      ? `<p style="margin:0 0 16px"><img src="${escapeHtml(qrUrl)}" alt="Código QR para transferir" width="220" style="background:#ffffff;padding:10px;border-radius:12px"></p>`
      : '';
  return {
    to,
    subject: `Recibimos tu orden ${order.number}`,
    text: [
      ...intro,
      rows.map(([label, value]) => `${label}: ${value}`).join('\n'),
      ...notes,
      footnote,
    ].join('\n\n'),
    html: mailPage(
      `${intro.map(p).join('')}<table style="width:100%;border-collapse:collapse;margin:0 0 24px;color:#ffffff">${table}</table>${notes.map(p).join('')}${qr}<p style="margin:0;font-size:13px;color:#a9a9b2">${escapeHtml(footnote)}</p>`,
    ),
  };
}
