import { deflateSync } from 'node:zlib';
import { extractText, getDocumentProxy } from 'unpdf';
import { orderPaper } from '../application/order-paper.js';
import type { PaperHeader } from '../application/paper-renderer.js';
import { DEFAULT_LAB_PROFILE } from '../domain/lab-profile.js';
import type { OrderRecord } from '../../orders/index.js';
import { PdfkitPaperRenderer } from './pdfkit-paper-renderer.js';

type ProcedureRecord = OrderRecord['procedures'][number];

const renderer = new PdfkitPaperRenderer();
const header: PaperHeader = {
  ...DEFAULT_LAB_PROFILE,
  phone: '300 000 0000',
  logo: null,
};
const work = (over: Partial<ProcedureRecord> = {}): ProcedureRecord => ({
  id: 'w',
  workType: 'Corona Zirconio ★★★',
  pieces: 2,
  teeth: '22,23',
  color: 'VITA B3',
  answers: null,
  authorization: 'AUTHORIZED',
  charge: { unitPrice: 285_000, toQuote: false, units: null, quoted: false },
  ...over,
});
const toQuote = work({
  workType: 'Barra especial',
  charge: { unitPrice: null, toQuote: true, units: null, quoted: false },
});
const paper = (over: Partial<OrderRecord> = {}) =>
  orderPaper(
    {
      id: 'o',
      number: 'D001',
      client: 'Dra. Prueba',
      clientId: 'c',
      technicianId: null,
      area: 'LAB',
      priority: 'PRIME',
      paymentStatus: 'PARTIAL',
      paid: 100_000,
      receivedAt: new Date('2026-12-28T15:00:00Z'),
      missingInfo: null,
      cancellation: null,
      procedures: [work()],
      ...over,
    },
    {
      id: 'c',
      code: 'CD001',
      name: 'Dra. Prueba',
      type: 'DOCTOR',
      address: 'Calle 1 # 2-3',
      phone: '311 111 1111',
      active: true,
    },
    'America/Bogota',
  );

const read = async (bytes: Buffer) => {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: true });
  const [, , width, height] = (await pdf.getPage(1)).view;
  return {
    text: text.replace(/\s+/g, ' '),
    pages: pdf.numPages,
    width,
    height,
  };
};
const first = { version: 1, issuedOn: '2026-12-29' };

/** PNG de 1×1 con transparencia; `pixels` deja dañar solo los datos de la imagen. */
function png(pixels: Buffer): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, Buffer.from(type), data, Buffer.alloc(4)]);
  };
  const size = Buffer.alloc(8);
  size.writeUInt32BE(1, 0);
  size.writeUInt32BE(1, 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', Buffer.concat([size, Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', pixels),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const logo = png(deflateSync(Buffer.from([0, 10, 20, 30, 255])));

describe('PdfkitPaperRenderer', () => {
  it('draws the invoice on one letter page, with works, prices and total only', async () => {
    const { text, pages, width, height } = await read(
      await renderer.invoice(paper(), header, first),
    );
    expect([pages, width, height]).toEqual([1, 612, 792]);
    for (const piece of [
      'N° D001',
      '29/12/2026',
      'Dra. Prueba',
      'Calle 1 # 2-3',
      '311 111 1111',
      'Martes 29/12/2026',
      'Corona Zirconio',
      'Dientes 22,23 · Color VITA B3',
      '$ 285.000 c/u',
      '$ 570.000',
      'Prime (+30 %)',
      '$ 171.000',
      '$ 741.000',
      '$60.000',
    ]) {
      expect(text).toContain(piece);
    }
    // Los abonos van por correo, no en la factura.
    expect(text).not.toMatch(/abon|saldo|pag[oó]|100\.000|versión|CD001/i);
  });

  it('names the version, and warns when something has no price yet', async () => {
    const { text } = await read(
      await renderer.invoice(
        paper({ priority: 'NORMAL', procedures: [work(), toQuote] }),
        header,
        { ...first, version: 2 },
      ),
    );
    expect(text).toContain('D001 · versión 2');
    expect(text).toContain('A cotizar');
    expect(text).toContain('el total puede cambiar');
    expect(text).not.toContain('Subtotal');
  });

  it('shows the discount and leaves out what was rejected', async () => {
    const { text } = await read(
      await renderer.invoice(
        paper({
          priority: 'NORMAL',
          discount: { amount: 70_000, reason: 'Cortesía' },
          procedures: [
            work(),
            work({ workType: 'Rechazado', authorization: 'REJECTED' }),
          ],
        }),
        header,
        first,
      ),
    );
    expect(text).toContain('- $ 70.000');
    expect(text).toContain('$ 500.000');
    expect(text).not.toContain('Rechazado');
  });

  it('a long order takes the pages it needs and loses no work', async () => {
    const procedures = Array.from({ length: 40 }, (_, i) =>
      work({ workType: `Trabajo largo ${i + 1}.` }),
    );
    const { text, pages } = await read(
      await renderer.invoice(paper({ procedures }), header, first),
    );
    expect(pages).toBeGreaterThan(1);
    expect(pages).toBeLessThan(5);
    for (const p of procedures) expect(text).toContain(p.workType);
  });

  it('draws the price ticket on one 80 mm strip as long as its content', async () => {
    const short = await read(await renderer.priceTicket(paper(), header));
    const long = await read(
      await renderer.priceTicket(
        paper({ procedures: Array.from({ length: 30 }, () => work()) }),
        header,
      ),
    );
    expect([short.pages, long.pages]).toEqual([1, 1]);
    expect(short.width).toBeCloseTo(226.77, 1);
    expect(short.height).toBeLessThan(500);
    expect(long.height).toBeGreaterThan(1000);
    expect(short.text).toContain('CD001');
    expect(short.text).toContain('2 × $ 285.000 = $ 570.000');
    expect(short.text).toContain('TOTAL: $ 741.000');
  });

  it('the work order has the client code but no name, contact or prices', async () => {
    const { text, pages } = await read(
      await renderer.workOrder(paper(), { ...header, logo }),
    );
    expect(pages).toBe(1);
    for (const piece of [
      'ORDEN DE TRABAJO N° D001',
      'PRIME',
      'MARTES 29/12/2026',
      'Código cliente: CD001',
      'Corona Zirconio',
      'Dientes 22,23 · Color VITA B3',
      'Cant: 2',
      'Listo',
    ]) {
      expect(text).toContain(piece);
    }
    expect(text).not.toMatch(/Dra\.|Calle|311 111|\$/);
  });

  it('accepts a good logo and refuses a damaged one', () => {
    expect(renderer.canDraw(logo)).toBe(true);
    expect(renderer.canDraw(png(Buffer.from('dañado')))).toBe(false);
    expect(renderer.canDraw(Buffer.from([0xff, 0xd8, 0xff]))).toBe(false);
  });
});
