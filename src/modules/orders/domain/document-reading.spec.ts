import { readDocumentText } from './document-reading.js';

const SEP = '- - - - - - - - - - - - - - - - - - - - - - - - - -';
const workOrder = `VANTIA
${SEP}
ORDEN DE TRABAJO N° 00026
07/12/2026 09:40
${SEP}
Doctor: x
${SEP}
TRABAJOS
Toma de color Digital y Valor Cromatico — T1 ·
servicio adicional
Cantidad: 1 [ ] Listo
Apoyos adicionales — T2 · Resina Impresa 3D
Cantidad: 2 [ ] Listo
${SEP}
Recibido por: ______`;
const ticket = `FACTURA N° 00026
${SEP}
DETALLE
Carilla Resina Impresa 3D — T2 · Resina Impresa 3D ·
dientes 22
1 x $ 138.000 = $ 138.000
Apoyos adicionales — T2 · Resina Impresa 3D
1 x A COTIZAR
${SEP}
Subtotal: $ 138.000
* Hay ítems a cotizar: el total puede cambiar.`;

describe('readDocumentText', () => {
  it('reads a work order: number and items with quantity, never marked to quote', () => {
    expect(readDocumentText(workOrder)).toEqual({
      documentType: 'WORK_ORDER',
      number: '00026',
      items: [
        {
          name: 'Toma de color Digital y Valor Cromatico',
          detail: 'T1 · servicio adicional',
          quantity: 1,
          toQuote: false,
        },
        {
          name: 'Apoyos adicionales',
          detail: 'T2 · Resina Impresa 3D',
          quantity: 2,
          toQuote: false,
        },
      ],
    });
  });

  it('reads a price ticket and marks only the item that says A COTIZAR', () => {
    const reading = readDocumentText(ticket)!;
    expect(reading.documentType).toBe('PRICE_TICKET');
    expect(reading.items.map((i) => [i.name, i.toQuote])).toEqual([
      ['Carilla Resina Impresa 3D', false],
      ['Apoyos adicionales', true],
    ]);
    expect(reading.items[0].detail).toBe('T2 · Resina Impresa 3D · dientes 22');
  });

  it('reads the lettered number the order script prints, in a work order and in a ticket', () => {
    expect(
      readDocumentText(workOrder.replace('N° 00026', 'N° D001'))?.number,
    ).toBe('D001');
    expect(readDocumentText(ticket.replace('N° 00026', 'Nº t45'))?.number).toBe(
      'T045',
    );
  });

  it('an item without a dash has no detail', () => {
    const text = `ORDEN DE TRABAJO N° 00001\nTRABAJOS\nCorona\nCantidad: 1 [ ] Listo`;
    expect(readDocumentText(text)!.items[0]).toMatchObject({
      name: 'Corona',
      detail: null,
    });
  });

  it.each([
    ['empty', ''],
    ['no header', 'TRABAJOS\nCorona\nCantidad: 1'],
    ['number 0', 'ORDEN DE TRABAJO N° 00000\nTRABAJOS\nCorona\nCantidad: 1'],
    ['header but no items', `ORDEN DE TRABAJO N° 00026\n${SEP}\nGracias`],
    [
      'an item that never closes',
      'ORDEN DE TRABAJO N° 00026\nTRABAJOS\nCorona sin cantidad',
    ],
    [
      'quantity 0',
      'ORDEN DE TRABAJO N° 00026\nTRABAJOS\nCorona\nCantidad: 0 [ ] Listo',
    ],
  ])('does not invent anything from unreadable content: %s', (_name, text) => {
    expect(readDocumentText(text)).toBeNull();
  });
});
