import readXlsxFile from 'read-excel-file/node';
import { startE2eApp } from './helpers/e2e-app.js';

const REPORT = '/api/reports/consolidated';

describe('Reportes: consolidado de piezas fresadas (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let zirconia: string;
  let pmma: string;
  let labOrder: { id: string; procedures: { id: string; workType: string }[] };
  let clinicOrder: { id: string; procedures: { id: string }[] };
  let revertible: { id: string };
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
  }).format(new Date());

  const api = () => e2e.api();
  const send = async (
    verb: 'post' | 'put',
    url: string,
    body: object,
    status: number,
  ) => (await e2e.asAdmin(api()[verb](url)).send(body).expect(status)).body;
  const catalog = async (kind: string, name: string) =>
    (await send('post', `/api/inventory/catalogs/${kind}`, { name }, 201))
      .id as string;
  const report = async (from = today, to = today) =>
    (
      await e2e
        .asAdmin(api().get(`${REPORT}?from=${from}&to=${to}`))
        .expect(200)
    ).body;
  const verify = (
    order: { id: string },
    procedure: string,
    discId: string,
    pieces: number,
  ) =>
    send(
      'post',
      `/api/orders/${order.id}/procedures/${procedure}/verifications`,
      { discId, pieces },
      201,
    );
  const prepareDisc = async (
    materialId: string,
    series: string,
    sequence: number,
  ) => {
    const id = (
      await e2e.prisma.disc.findFirstOrThrow({
        where: { reference: { materialId }, series: null },
      })
    ).id;
    await send('put', `/api/discs/${id}/number`, { series, sequence }, 200);
    const edgar = (
      await e2e.prisma.user.findUniqueOrThrow({
        where: { email: 'tech@test.lab' },
      })
    ).id;
    await send(
      'post',
      `/api/discs/${id}/delivery`,
      { recipientId: edgar },
      201,
    );
    return id;
  };

  beforeAll(async () => {
    e2e = await startE2eApp();
    const [brandId, discTypeId, colorId] = [
      await catalog('brands', 'Aidite'),
      await catalog('disc-types', 'Multicapa'),
      await catalog('colors', 'A2'),
    ];
    const materials = [
      await catalog('materials', 'Zirconio'),
      await catalog('materials', 'PMMA'),
    ];
    const items: { referenceId: string; quantity: number }[] = [];
    for (const materialId of materials) {
      const ref = await send(
        'post',
        '/api/inventory/references',
        { materialId, brandId, discTypeId, colorId, diameter: 98, height: 18 },
        201,
      );
      items.push({ referenceId: ref.id, quantity: 1 });
    }
    await send(
      'post',
      '/api/inventory/intakes',
      {
        supplier: 'Dental Mayor',
        invoiceNumber: 'R-1',
        date: '2026-12-10',
        items,
      },
      201,
    );
    zirconia = await prepareDisc(materials[0], 'NUMERIC', 228);
    pmma = await prepareDisc(materials[1], 'PM', 10);

    labOrder = await send(
      'post',
      '/api/orders',
      {
        number: '00090',
        client: 'Cliente Rep',
        area: 'LAB',
        procedures: [
          { workType: 'Corona', pieces: 3 },
          { workType: 'Apoyo', pieces: 2 },
        ],
      },
      201,
    );
    clinicOrder = await send(
      'post',
      '/api/orders',
      {
        number: '00091',
        client: 'Cliente Rep',
        area: 'CLINIC',
        procedures: [{ workType: 'Provisional', pieces: 2 }],
      },
      201,
    );
  });
  afterAll(() => e2e.close());

  const procedure = (workType: string) =>
    labOrder.procedures.find((p) => p.workType === workType)!.id;

  it('is ADMIN only', async () => {
    await api().get(`${REPORT}?from=${today}&to=${today}`).expect(401);
    await e2e
      .asTech(api().get(`${REPORT}?from=${today}&to=${today}`))
      .expect(403);
  });

  it('with no verifications gives zeros', async () => {
    const empty = await report();
    expect(empty.total).toBe(0);
    expect(empty.byDay).toEqual([{ key: today, pieces: 0 }]);
    expect(empty.byArea).toEqual([
      { key: 'LAB', pieces: 0 },
      { key: 'CLINIC', pieces: 0 },
    ]);
    expect(empty.byMaterial).toEqual([]);
  });

  it('counts the current valid pieces, one total with many groupings', async () => {
    await verify(labOrder, procedure('Corona'), zirconia, 3);
    revertible = await verify(labOrder, procedure('Apoyo'), zirconia, 4);
    await verify(clinicOrder, clinicOrder.procedures[0].id, pmma, 2);

    const full = await report();
    expect(full.total).toBe(9);
    expect(full.byArea).toEqual([
      { key: 'LAB', pieces: 7 },
      { key: 'CLINIC', pieces: 2 },
    ]);
    expect(full.byMaterial).toEqual([
      { key: 'Zirconio', pieces: 7 },
      { key: 'PMMA', pieces: 2 },
    ]);
    expect(full.byProcedure).toEqual([
      { key: 'Apoyo', pieces: 4 },
      { key: 'Corona', pieces: 3 },
      { key: 'Provisional', pieces: 2 },
    ]);
    expect(full.byDay).toEqual([{ key: today, pieces: 9 }]);
    expect(full.byMonth).toEqual([{ key: today.slice(0, 7), pieces: 9 }]);
  });

  it('matches the valid records: a revert leaves out its pieces, a reprocess never adds', async () => {
    await send(
      'post',
      `/api/orders/${labOrder.id}/procedures/${procedure('Corona')}/reprocesses`,
      {
        originalVerificationId: (
          await e2e.prisma.verification.findFirstOrThrow({
            where: { procedureId: procedure('Corona') },
          })
        ).id,
        discId: zirconia,
        pieces: 1,
        reason: 'Fresa rota',
      },
      201,
    );
    expect((await report()).total).toBe(9);

    await send(
      'post',
      `/api/orders/${labOrder.id}/verifications/${revertible.id}/revert`,
      { reason: 'Eran otras piezas' },
      200,
    );
    const after = await report();
    const valid = await e2e.prisma.verification.aggregate({
      where: { revertedAt: null },
      _sum: { pieces: true },
    });
    expect(after.total).toBe(valid._sum.pieces);
    expect(after.total).toBe(5);
    expect(after.byProcedure.map((p: { key: string }) => p.key)).not.toContain(
      'Apoyo',
    );
  });

  it('counts by the current area of the order (a correction moves its pieces)', async () => {
    await send(
      'put',
      `/api/orders/${labOrder.id}/area`,
      { area: 'CLINIC' },
      200,
    );
    const moved = await report();
    expect(moved.byArea).toEqual([
      { key: 'LAB', pieces: 0 },
      { key: 'CLINIC', pieces: 5 },
    ]);
    expect(moved.total).toBe(5);
  });

  it('fills the whole range with zeros and ignores other days', async () => {
    const week = await report('2020-01-01', '2020-01-07');
    expect(week.total).toBe(0);
    expect(week.byDay).toHaveLength(7);
    expect(week.byMonth).toEqual([{ key: '2020-01', pieces: 0 }]);
  });

  it('refuses bad ranges', async () => {
    const code = async (query: string, status: number) =>
      (await e2e.asAdmin(api().get(`${REPORT}${query}`)).expect(status)).body
        .code;
    expect(await code('?from=2026-02-30&to=2026-03-01', 422)).toBe(
      'REPORT_DATE_INVALID',
    );
    expect(await code('?from=2026-12-02&to=2026-12-01', 422)).toBe(
      'REPORT_RANGE_INVALID',
    );
    expect(await code('?from=2024-01-01&to=2026-01-01', 422)).toBe(
      'REPORT_RANGE_TOO_LONG',
    );
    await e2e.asAdmin(api().get(`${REPORT}?from=${today}`)).expect(400);
  });

  describe('inventory and discs reports', () => {
    const INV = '/api/reports/inventory';
    // El ingreso del arranque es del 10-dic-2026; las entregas, de hoy: el periodo cubre ambos.
    const from = today < '2026-12-10' ? today : '2026-12-10';
    const to = today > '2026-12-10' ? today : '2026-12-10';
    const get = async (path: string, query = '') =>
      (await e2e.asAdmin(api().get(`${INV}/${path}?${query}`)).expect(200))
        .body;
    const dated = (extra = '') => `from=${from}&to=${to}${extra}`;

    it('are ADMIN only', async () => {
      for (const path of [
        'stock',
        'in-use',
        `movements?${dated()}`,
        `usage-times?${dated()}`,
        `purchases?${dated()}`,
      ]) {
        await api().get(`${INV}/${path}`).expect(401);
        await e2e.asTech(api().get(`${INV}/${path}`)).expect(403);
      }
    });

    it('stock: current stock per reference, filtered by material and by reference', async () => {
      const all = await get('stock');
      expect(all.totals).toEqual({ available: 0, inUse: 2, retired: 0 });
      expect(
        all.items
          .map((i: { material: string }) => i.material)
          .sort((a: string, b: string) => a.localeCompare(b)),
      ).toEqual(['PMMA', 'Zirconio']);
      const onlyPmma = await get(
        'stock',
        `materialId=${(await e2e.prisma.catalogItem.findFirstOrThrow({ where: { name: 'PMMA' } })).id}`,
      );
      expect(onlyPmma.items).toHaveLength(1);
      const reference = all.items[0].referenceId;
      expect(
        (await get('stock', `referenceId=${reference}`)).items,
      ).toHaveLength(1);
    });

    it('in-use: the discs in production now, with who has them and since when', async () => {
      const report = await get('in-use');
      expect(report.total).toBe(2);
      expect(
        report.items
          .map((i: { discNumber: string }) => i.discNumber)
          .sort((a: string, b: string) => a.localeCompare(b)),
      ).toEqual(['#228', 'PM10']);
      expect(report.items[0]).toMatchObject({
        recipient: 'Tech',
        since: today,
        days: 0,
      });
    });

    it('movements: intake, deliveries and returns in order, matching the records', async () => {
      await send(
        'post',
        `/api/discs/${pmma}/return`,
        { endDate: today, outcome: 'EXHAUSTED' },
        201,
      );
      const report = await get('movements', dated());
      expect(report.byType).toEqual({ INTAKE: 2, DELIVERY: 2, RETURN: 1 });
      expect(report.items[0]).toMatchObject({
        type: 'INTAKE',
        date: '2026-12-10',
        detail: 'Dental Mayor · R-1',
      });
      expect(report.items.at(-1)).toMatchObject({
        type: 'RETURN',
        discNumber: 'PM10',
        detail: 'Agotado',
      });
      expect(await e2e.prisma.discUse.count()).toBe(2);
      const zirconiaOnly = await get(
        'movements',
        dated(
          `&materialId=${(await e2e.prisma.catalogItem.findFirstOrThrow({ where: { name: 'Zirconio' } })).id}`,
        ),
      );
      expect(zirconiaOnly.byType).toEqual({
        INTAKE: 1,
        DELIVERY: 1,
        RETURN: 0,
      });
    });

    it('usage-times: finished uses with their duration and the averages', async () => {
      const report = await get('usage-times', dated());
      expect(report).toMatchObject({ uses: 1, averageDays: 0 });
      expect(report.items[0]).toMatchObject({
        discNumber: 'PM10',
        days: 0,
        outcome: 'EXHAUSTED',
        endedOn: today,
      });
      expect(report.byMaterial).toEqual([
        { material: 'PMMA', uses: 1, averageDays: 0 },
      ]);
      expect((await get('in-use')).total).toBe(1);
    });

    it('purchases: by supplier, with invoices, discs and detail per reference', async () => {
      const report = await get('purchases', dated());
      expect(report).toMatchObject({ invoices: 1, discs: 2 });
      expect(report.suppliers[0]).toMatchObject({
        supplier: 'Dental Mayor',
        invoices: 1,
        discs: 2,
      });
      expect(report.suppliers[0].lines).toHaveLength(2);
      expect(await get('purchases', 'from=2020-01-01&to=2020-01-31')).toEqual({
        invoices: 0,
        discs: 0,
        suppliers: [],
      });
    });

    it('refuses bad filters and ranges', async () => {
      await e2e
        .asAdmin(api().get(`${INV}/movements?from=2026-02-30&to=2026-03-01`))
        .expect(422);
      await e2e
        .asAdmin(api().get(`${INV}/purchases?from=2024-01-01&to=2026-01-01`))
        .expect(422);
      await e2e.asAdmin(api().get(`${INV}/purchases`)).expect(400);
      await e2e.asAdmin(api().get(`${INV}/stock?materialId=no`)).expect(400);
    });
  });

  describe('Excel export (#42)', () => {
    const range = 'from=2026-12-10&to=2027-12-09';
    const XLSX =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const ROUTES = [
      'consolidated/export?' + range,
      'inventory/stock/export',
      'inventory/in-use/export',
      `inventory/movements/export?${range}`,
      `inventory/usage-times/export?${range}`,
      `inventory/purchases/export?${range}`,
    ];
    const download = async (path: string) => {
      const res = await e2e
        .asAdmin(api().get(`/api/reports/${path}`))
        .buffer(true)
        .parse((response, done) => {
          const chunks: Buffer[] = [];
          response.on('data', (c: Buffer) => chunks.push(c));
          response.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      return {
        headers: res.headers,
        sheets: await readXlsxFile(res.body as Buffer),
      };
    };
    const json = async (path: string) =>
      (await e2e.asAdmin(api().get(`/api/reports/${path}`)).expect(200)).body;
    const sheet = (
      file: { sheets: { sheet: string; data: unknown[][] }[] },
      name: string,
    ) => file.sheets.find((s) => s.sheet === name)!.data;

    it('every export is ADMIN only', async () => {
      for (const route of ROUTES) {
        await api().get(`/api/reports/${route}`).expect(401);
        await e2e.asTech(api().get(`/api/reports/${route}`)).expect(403);
      }
    });

    it('every export downloads a real .xlsx with its name', async () => {
      for (const route of ROUTES) {
        const { headers, sheets } = await download(route);
        expect(headers['content-type']).toContain(XLSX);
        expect(headers['content-disposition']).toMatch(
          /^attachment; filename="[a-z-]+_[\d-]+(_[\d-]+)?\.xlsx"$/,
        );
        expect(sheets.length).toBeGreaterThan(0);
      }
    });

    it('the consolidated file has the same numbers as the report on screen', async () => {
      const screen = await json(`consolidated?${range}`);
      const file = await download(`consolidated/export?${range}`);
      expect(sheet(file, 'Resumen')[1]).toEqual([
        '2026-12-10',
        '2027-12-09',
        screen.total,
      ]);
      expect(sheet(file, 'Por material').slice(1)).toEqual(
        screen.byMaterial.map((m: { key: string; pieces: number }) => [
          m.key,
          m.pieces,
        ]),
      );
      expect(sheet(file, 'Por procedimiento').slice(1)).toEqual(
        screen.byProcedure.map((m: { key: string; pieces: number }) => [
          m.key,
          m.pieces,
        ]),
      );
      expect(sheet(file, 'Por día')).toHaveLength(screen.byDay.length + 1);
      expect(sheet(file, 'Por área').slice(1)).toEqual([
        ['Laboratorio', screen.byArea[0].pieces],
        ['Clínica', screen.byArea[1].pieces],
      ]);
    });

    it('the inventory files have the same rows as their screen reports', async () => {
      const stock = await json('inventory/stock');
      expect(
        sheet(await download('inventory/stock/export'), 'Existencias'),
      ).toHaveLength(stock.items.length + 2); // encabezado + total

      const movements = await json(`inventory/movements?${range}`);
      expect(
        sheet(
          await download(`inventory/movements/export?${range}`),
          'Movimientos',
        )
          .slice(1)
          .map((r) => r[5]),
      ).toEqual(movements.items.map((i: { quantity: number }) => i.quantity));

      const usage = await json(`inventory/usage-times?${range}`);
      const usageFile = await download(`inventory/usage-times/export?${range}`);
      expect(sheet(usageFile, 'Usos terminados')).toHaveLength(usage.uses + 1);
      expect(sheet(usageFile, 'Promedios')[1]).toEqual([
        'Todos',
        usage.uses,
        usage.averageDays,
      ]);

      const purchases = await json(`inventory/purchases?${range}`);
      const purchasesFile = await download(
        `inventory/purchases/export?${range}`,
      );
      expect(sheet(purchasesFile, 'Proveedores').slice(1)).toEqual(
        purchases.suppliers.map(
          (s: { supplier: string; invoices: number; discs: number }) => [
            s.supplier,
            s.invoices,
            s.discs,
          ],
        ),
      );
      const inUse = await json('inventory/in-use');
      expect(
        sheet(await download('inventory/in-use/export'), 'Discos en uso'),
      ).toHaveLength(inUse.total + 1);
    });

    it('has no patient or client data, only what the reports hold, and the filters carry over', async () => {
      for (const route of ROUTES) {
        const { sheets } = await download(route);
        expect(JSON.stringify(sheets)).not.toMatch(/Cliente Rep|Dra\. Demo/);
      }
      const onlyPmma = (
        await e2e.prisma.catalogItem.findFirstOrThrow({
          where: { name: 'PMMA' },
        })
      ).id;
      const filtered = await download(
        `inventory/movements/export?${range}&materialId=${onlyPmma}`,
      );
      const materials = new Set(
        sheet(filtered, 'Movimientos')
          .slice(1)
          .map((r) => r[3]),
      );
      expect([...materials]).toEqual(['PMMA']);
    });

    it('refuses bad ranges like the screen reports do (a JSON error, not a file)', async () => {
      const res = await e2e
        .asAdmin(
          api().get(
            '/api/reports/consolidated/export?from=2026-02-30&to=2026-03-01',
          ),
        )
        .expect(422);
      expect(res.body.code).toBe('REPORT_DATE_INVALID');
      await e2e
        .asAdmin(api().get('/api/reports/inventory/purchases/export'))
        .expect(400);
    });
  });
});
