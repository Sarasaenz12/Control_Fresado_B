import type { LabProfileView } from '../../billing/index.js';
import type { OrderView } from '../../orders/index.js';
import { orderMail } from './order-mail.js';

const lab: LabProfileView = {
  name: 'VANTIA',
  phone: '300 000 0000',
  email: null,
  address: 'Calle 1 # 2-3',
  footerNote: null,
  transferKey: '@llave-demo',
  hasLogo: false,
  hasTransferQr: true,
};
const order = (over: object = {}) =>
  ({
    number: 'D001',
    dueDate: '2026-12-31',
    procedures: [
      { workType: 'Corona <Demo>', price: { units: 2, amount: 510_000 } },
      { workType: 'Abutment', price: { units: 1, amount: null } },
    ],
    pricing: { prime: 153_000, total: 663_000, toQuote: 1 },
    ...over,
  }) as unknown as OrderView;
const mail = (over: object = {}) =>
  orderMail({
    to: 'doctora@prueba.test',
    order: order(),
    paymentMethod: 'TRANSFER',
    lab,
    steps: ['Lleva el modelo.'],
    qrUrl: 'http://api/qr',
    ...over,
  });

describe('orderMail', () => {
  it('sums up the works, the Prime charge and the total', () => {
    const { subject, text, html } = mail();
    expect(subject).toBe('Recibimos tu orden D001');
    expect(text).toContain('2 × Corona <Demo>: $ 510.000');
    expect(text).toContain('Abutment: A cotizar');
    expect(text).toContain('Prime (+30 %): $ 153.000');
    expect(text).toContain('Total: $ 663.000');
    expect(text).toContain('no está sumado');
    expect(text).toContain('Lleva el modelo.');
    expect(html).toContain('Corona &lt;Demo&gt;');
  });

  it('a transfer brings the key, the QR and where to send the receipt', () => {
    const { text, html } = mail();
    expect(text).toContain('Transfiere a: @llave-demo');
    expect(text).toContain('sube el comprobante en «Mis pedidos»');
    expect(html).toContain('src="http://api/qr"');
  });

  it('without transfer details yet it does not invent them', () => {
    const { text, html } = mail({
      lab: { ...lab, transferKey: null, hasTransferQr: false, phone: null },
    });
    expect(text).toContain('VANTIA te confirma a dónde transferir');
    expect(html).not.toContain('<img');
  });

  it('cash is paid at the office, with no transfer details', () => {
    const { text, html } = mail({
      paymentMethod: 'CASH',
      order: order({ pricing: { prime: 0, total: 510_000, toQuote: 0 } }),
    });
    expect(text).toContain('en la oficina de VANTIA: Calle 1 # 2-3');
    expect(text + html).not.toMatch(/llave-demo|<img|Prime|sumado/);
  });
});
