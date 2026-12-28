import { inflateSync } from 'node:zlib';
import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PRIME_PERCENT } from '../../orders/index.js';
import type { OrderPaper, PaperWork } from '../application/order-paper.js';
import {
  PaperRenderer,
  type PaperHeader,
} from '../application/paper-renderer.js';
import {
  invoiceTitle,
  longDay,
  money,
  printable,
  shortDay,
} from '../domain/paper-text.js';

type Doc = PDFKit.PDFDocument;

const REGULAR = 'Helvetica';
const BOLD = 'Helvetica-Bold';
const GREY = '#6b6b6b';
const LINE = '#d9d9d9';

const LETTER = { width: 612, height: 792, margin: 48 };
/** Papel de 80 mm con el margen que deja la impresora. */
const TICKET = { width: 226.77, margin: 11 };
/** Alto de sobra para medir el ticket antes de cortarlo a su medida. */
const TALL = 14_000;
/** Tope de la imagen ya descomprimida: una pequeña puede inflarse hasta agotar la memoria. */
const MAX_IMAGE_BYTES = 64 * 1024 * 1024;

const LAB_TAGLINE = 'LABORATORIO DENTAL DIGITAL';
const MAY_CHANGE = 'Hay trabajos sin precio: el total puede cambiar.';

const amountText = ({ price }: PaperWork): string => {
  if (price.amount !== null) return money(price.amount);
  return price.status === 'TO_QUOTE' ? 'A cotizar' : 'Sin precio';
};

const detailText = ({ teeth, color }: PaperWork): string =>
  [teeth && `Dientes ${teeth}`, color && `Color ${color}`]
    .filter(Boolean)
    .join(' · ');

const priorityText = ({ priority }: OrderPaper) =>
  priority === 'PRIME' ? 'Prime' : 'Normal';

/** Renglones entre los trabajos y el total: solo los que cambian la cuenta. */
function adjustments({ pricing }: OrderPaper): [string, string][] {
  const rows: [string, string][] = [];
  if (pricing.prime) {
    rows.push([`Prime (+${PRIME_PERCENT} %)`, money(pricing.prime)]);
  }
  if (pricing.discount) {
    rows.push(['Descuento', `- ${money(pricing.discount.amount)}`]);
  }
  return rows.length ? [['Subtotal', money(pricing.subtotal)], ...rows] : [];
}

/** Escribe sin garabatos: todo texto del papel pasa por aquí. */
function write(
  doc: Doc,
  text: string,
  style: {
    x: number;
    width: number;
    y?: number;
    size?: number;
    bold?: boolean;
    color?: string;
    align?: 'left' | 'center' | 'right';
    spacing?: number;
  },
) {
  doc
    .font(style.bold ? BOLD : REGULAR)
    .fontSize(style.size ?? 9)
    .fillColor(style.color ?? 'black')
    .text(printable(text), style.x, style.y ?? doc.y, {
      width: style.width,
      align: style.align,
      characterSpacing: style.spacing,
    });
}

function drawLogo(
  doc: Doc,
  logo: Buffer,
  box: { x: number; width: number; height: number; align?: 'center' },
) {
  const top = doc.y;
  doc.image(logo, box.x, top, {
    fit: [box.width, box.height],
    align: box.align,
  });
  doc.y = top + box.height + 6;
}

@Injectable()
export class PdfkitPaperRenderer extends PaperRenderer {
  invoice(
    paper: OrderPaper,
    header: PaperHeader,
    issue: { version: number; issuedOn: string },
  ): Promise<Buffer> {
    const doc = new PDFDocument({
      size: [LETTER.width, LETTER.height],
      margin: LETTER.margin,
      info: {
        Title: printable(
          `Factura ${invoiceTitle(paper.number, issue.version)}`,
        ),
      },
    });
    drawInvoice(doc, paper, header, issue);
    return toBuffer(doc);
  }

  priceTicket(paper: OrderPaper, header: PaperHeader): Promise<Buffer> {
    return ticket(`Ticket de precios ${paper.number}`, (doc) =>
      drawPriceTicket(doc, paper, header),
    );
  }

  workOrder(paper: OrderPaper, header: PaperHeader): Promise<Buffer> {
    return ticket(`Orden de trabajo ${paper.number}`, (doc) =>
      drawWorkOrder(doc, paper, header),
    );
  }

  canDraw(image: Buffer): boolean {
    try {
      // `openImage` no está en los tipos de pdfkit, y solo lee el encabezado.
      const doc = new PDFDocument() as unknown as {
        openImage(src: Buffer): { image?: { imgData?: Uint8Array } };
      };
      const pixels = doc.openImage(image).image?.imgData;
      // Los píxeles de un PNG se descomprimen aparte, donde un error tumbaría el servidor: se prueban aquí.
      if (pixels) inflateSync(pixels, { maxOutputLength: MAX_IMAGE_BYTES });
      return true;
    } catch {
      return false;
    }
  }
}

function toBuffer(doc: Doc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

/** Se dibuja dos veces: la primera mide el alto, la segunda sale en un papel de ese largo exacto. */
function ticket(title: string, draw: (doc: Doc) => void): Promise<Buffer> {
  const page = (height: number) =>
    new PDFDocument({
      size: [TICKET.width, height],
      margin: TICKET.margin,
      info: { Title: printable(title) },
    });
  const draft = page(TALL);
  draw(draft);
  const doc = page(draft.y + TICKET.margin * 2);
  draw(doc);
  return toBuffer(doc);
}

function drawInvoice(
  doc: Doc,
  paper: OrderPaper,
  header: PaperHeader,
  issue: { version: number; issuedOn: string },
) {
  const left = LETTER.margin;
  const width = LETTER.width - LETTER.margin * 2;
  const right = left + width;
  const bottom = LETTER.height - LETTER.margin;
  /** Pasa a otra hoja si lo que sigue no cabe entero. */
  const room = (height: number) => {
    if (doc.y + height > bottom) doc.addPage();
  };
  const rule = () => {
    doc
      .moveTo(left, doc.y)
      .lineTo(right, doc.y)
      .lineWidth(0.7)
      .strokeColor(LINE)
      .stroke();
    doc.y += 10;
  };

  // Encabezado: VANTIA a la izquierda, la factura a la derecha.
  const half = width / 2;
  if (header.logo)
    drawLogo(doc, header.logo, { x: left, width: half - 20, height: 48 });
  write(doc, header.name, { x: left, width: half, size: 18, bold: true });
  write(doc, LAB_TAGLINE, {
    x: left,
    width: half,
    size: 7.5,
    color: GREY,
    spacing: 1.4,
  });
  const headerEnd = doc.y;
  const sideText = { x: left + half, width: half, align: 'right' as const };
  write(doc, 'FACTURA', { ...sideText, y: left, size: 8, color: GREY });
  write(doc, `N° ${invoiceTitle(paper.number, issue.version)}`, {
    ...sideText,
    size: 13,
    bold: true,
  });
  write(doc, shortDay(issue.issuedOn), { ...sideText, color: GREY });
  doc.y = Math.max(headerEnd, doc.y) + 24;

  // Cliente a la izquierda; prioridad y entrega a la derecha.
  const boxTop = doc.y;
  write(doc, 'CLIENTE', { x: left, width: half, size: 7.5, color: GREY });
  write(doc, paper.client.name, { x: left, width: half, size: 12, bold: true });
  for (const line of [paper.client.address, paper.client.phone]) {
    if (line) write(doc, line, { x: left, width: half - 20 });
  }
  const clientEnd = doc.y;
  write(doc, 'ENTREGA ESTIMADA', {
    ...sideText,
    y: boxTop,
    size: 7.5,
    color: GREY,
  });
  write(doc, longDay(paper.dueOn), { ...sideText, size: 12, bold: true });
  write(doc, `Prioridad ${priorityText(paper)}`, sideText);
  doc.y = Math.max(clientEnd, doc.y) + 24;

  write(doc, 'DETALLE', { x: left, width, size: 7.5, color: GREY });
  doc.y += 6;
  rule();
  const nameWidth = width - 200;
  for (const work of paper.works) {
    const name = printable(work.name);
    const detail = printable(detailText(work));
    doc.font(BOLD).fontSize(10.5);
    const nameHeight = doc.heightOfString(name, { width: nameWidth });
    doc.font(REGULAR).fontSize(9);
    room(nameHeight + doc.heightOfString(detail, { width: nameWidth }) + 20);
    const top = doc.y;
    write(doc, name, { x: left, width: nameWidth, size: 10.5, bold: true });
    if (detail) write(doc, detail, { x: left, width: nameWidth, color: GREY });
    const end = doc.y;
    const { units, unitPrice, amount } = work.price;
    write(doc, `${units} ×`, {
      x: right - 190,
      width: 50,
      y: top,
      size: 10,
      color: GREY,
      align: 'right',
    });
    const price = { x: right - 130, width: 130, align: 'right' as const };
    write(doc, amountText(work), { ...price, y: top, size: 10.5 });
    if (amount !== null && units > 1) {
      write(doc, `${money(unitPrice!)} c/u`, {
        ...price,
        size: 8,
        color: GREY,
      });
    }
    doc.y = Math.max(end, doc.y) + 9;
    rule();
  }

  const extra = adjustments(paper);
  room(extra.length * 16 + 60);
  const totalRow = (label: string, value: string, bold: boolean) => {
    const y = doc.y;
    const style = {
      y,
      bold,
      size: bold ? 14 : 10,
      color: bold ? 'black' : GREY,
    };
    write(doc, label, { x: left, width: half, ...style });
    write(doc, value, { ...sideText, ...style });
    doc.y += 4;
  };
  for (const [label, value] of extra) totalRow(label, value, false);
  totalRow('Total', money(paper.pricing.total), true);
  if (paper.mayChange) write(doc, MAY_CHANGE, { x: left, width, bold: true });

  // Nota y contacto al final de lo escrito, sin forzar una hoja casi vacía.
  const contact = [header.address, header.phone, header.email]
    .filter(Boolean)
    .join(' · ');
  const closing = [
    header.footerNote,
    contact && `${header.name} · ${contact}`,
  ].filter((t) => !!t) as string[];
  doc.font(REGULAR).fontSize(8);
  room(
    closing.reduce(
      (sum, t) => sum + doc.heightOfString(printable(t), { width }) + 6,
      24,
    ),
  );
  doc.y += 24;
  for (const text of closing) {
    write(doc, text, { x: left, width, size: 8, color: GREY });
    doc.y += 6;
  }
}

const ticketBox = {
  x: TICKET.margin,
  width: TICKET.width - TICKET.margin * 2,
};

function dashes(doc: Doc) {
  const y = doc.y + 5;
  doc
    .moveTo(ticketBox.x, y)
    .lineTo(ticketBox.x + ticketBox.width, y)
    .lineWidth(0.7)
    .dash(3, { space: 3 })
    .strokeColor('black')
    .stroke()
    .undash();
  doc.y = y + 6;
}

/** Lo común de los dos tickets: VANTIA, el número y la franja negra con la entrega. */
function ticketTop(
  doc: Doc,
  title: string,
  paper: OrderPaper,
  header: PaperHeader,
) {
  const center = { ...ticketBox, align: 'center' as const };
  if (header.logo) {
    drawLogo(doc, header.logo, { ...ticketBox, height: 40, align: 'center' });
  }
  write(doc, header.name, { ...center, size: 15, bold: true });
  write(doc, LAB_TAGLINE, { ...center, size: 7 });
  if (header.phone)
    write(doc, `Tel. ${header.phone}`, { ...center, size: 7.5 });
  dashes(doc);
  write(doc, title, { ...center, size: 12.5, bold: true });
  write(doc, `Recibida: ${shortDay(paper.receivedOn)}`, { ...center, size: 8 });
  doc.y += 4;

  const band = { ...center, bold: true, color: 'white', size: 11 };
  const top = doc.y;
  const lines = [
    priorityText(paper).toUpperCase(),
    `ENTREGAR: ${longDay(paper.dueOn).toUpperCase()}`,
  ];
  doc.font(BOLD).fontSize(band.size);
  const height =
    lines.reduce((sum, l) => sum + doc.heightOfString(l, ticketBox), 0) + 12;
  doc.rect(ticketBox.x, top, ticketBox.width, height).fill('black');
  doc.y = top + 7;
  for (const line of lines) write(doc, line, band);
  doc.y = top + height + 6;
}

function drawPriceTicket(doc: Doc, paper: OrderPaper, header: PaperHeader) {
  const right = { ...ticketBox, align: 'right' as const };
  ticketTop(doc, `ORDEN N° ${paper.number}`, paper, header);
  write(doc, paper.client.name, { ...ticketBox, size: 11, bold: true });
  for (const line of [
    paper.client.code && `Código: ${paper.client.code}`,
    paper.client.address,
    paper.client.phone,
  ]) {
    if (line) write(doc, line, ticketBox);
  }
  dashes(doc);
  for (const work of paper.works) {
    write(doc, work.name, { ...ticketBox, size: 9.5, bold: true });
    const detail = detailText(work);
    if (detail) write(doc, detail, { ...ticketBox, size: 8.5 });
    const { units, unitPrice, amount } = work.price;
    write(
      doc,
      amount === null
        ? `${units} × ${amountText(work)}`
        : `${units} × ${money(unitPrice!)} = ${money(amount)}`,
      { ...right, size: 9.5 },
    );
    doc.y += 4;
  }
  dashes(doc);
  for (const [label, value] of adjustments(paper)) {
    write(doc, `${label}: ${value}`, right);
  }
  write(doc, `TOTAL: ${money(paper.pricing.total)}`, {
    ...right,
    size: 13,
    bold: true,
  });
  if (paper.mayChange) write(doc, MAY_CHANGE, { ...ticketBox, bold: true });
}

/** Sin precios, sin nombre del cliente y sin paciente: el técnico trabaja con el número y el código. */
function drawWorkOrder(doc: Doc, paper: OrderPaper, header: PaperHeader) {
  ticketTop(doc, `ORDEN DE TRABAJO N° ${paper.number}`, paper, header);
  if (paper.client.code) {
    write(doc, `Código cliente: ${paper.client.code}`, {
      ...ticketBox,
      size: 11,
      bold: true,
    });
  }
  dashes(doc);
  for (const work of paper.works) {
    write(doc, work.name, { ...ticketBox, size: 10, bold: true });
    const detail = detailText(work);
    if (detail) write(doc, detail, ticketBox);
    if (work.details) write(doc, work.details, ticketBox);
    const y = doc.y + 2;
    const boxX = ticketBox.x + 90;
    write(doc, `Cant: ${work.pieces}`, { ...ticketBox, y, size: 9.5 });
    doc.rect(boxX, y, 9, 9).lineWidth(0.8).strokeColor('black').stroke();
    write(doc, 'Listo', { x: boxX + 14, width: 60, y, size: 9.5 });
    doc.y += 5;
  }
  dashes(doc);
  for (const label of ['Recibido por:', 'Entregado el:', 'Control calidad:']) {
    doc.y += 5;
    write(doc, `${label} ____________________`, ticketBox);
  }
}
