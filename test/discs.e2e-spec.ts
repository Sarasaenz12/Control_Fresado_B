import type request from 'supertest';
import { localDay } from '../src/common/time/day-range.js';
import { keysOf, startE2eApp } from './helpers/e2e-app.js';

const CATALOGS = '/api/inventory/catalogs';
const DISCS = '/api/discs';

describe('Discs and numbering (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  let ids: string[];

  const api = () => e2e.api();
  const asAdmin = (req: request.Test) => e2e.asAdmin(req);
  const addCatalog = async (kind: string, name: string) =>
    (
      await asAdmin(api().post(`${CATALOGS}/${kind}`))
        .send({ name })
        .expect(201)
    ).body.id as string;
  const assign = (id: string, series: string, sequence: number) =>
    asAdmin(api().put(`${DISCS}/${id}/number`)).send({ series, sequence });
  const next = async (series: string) =>
    (
      await asAdmin(api().get(`${DISCS}/next-number?series=${series}`)).expect(
        200,
      )
    ).body;

  beforeAll(async () => {
    e2e = await startE2eApp();
    const reference = (
      await asAdmin(api().post('/api/inventory/references'))
        .send({
          materialId: await addCatalog('materials', 'Zirconio'),
          brandId: await addCatalog('brands', 'Aidite'),
          discTypeId: await addCatalog('disc-types', 'Multicapa'),
          colorId: await addCatalog('colors', 'A2'),
          diameter: 98,
          height: 18,
        })
        .expect(201)
    ).body.id as string;
    await asAdmin(api().post('/api/inventory/intakes'))
      .send({
        supplier: 'Dental Mayor',
        invoiceNumber: 'D-1',
        date: '2026-12-10',
        items: [{ referenceId: reference, quantity: 8 }],
      })
      .expect(201);
    ids = (
      await asAdmin(api().get(`${DISCS}?unnumbered=true`)).expect(200)
    ).body.map((d: { id: string }) => d.id);
  });
  afterAll(() => e2e.close());

  it('is closed to anonymous (401) and technicians (403)', async () => {
    await api().get(DISCS).expect(401);
    await e2e.asTech(api().get(DISCS)).expect(403);
  });

  it('lists the discs an intake created, without number, with minimal fields', async () => {
    expect(ids).toHaveLength(8);
    const res = await asAdmin(api().get(`${DISCS}/${ids[0]}`)).expect(200);
    expect(keysOf(res.body)).toEqual([
      'historicalCode',
      'id',
      'number',
      'reference',
      'referenceId',
      'status',
    ]);
    expect(res.body).toMatchObject({
      number: null,
      status: 'AVAILABLE',
      reference: '98×18 A2',
    });
  });

  it('suggests the first number of each series', async () => {
    expect(await next('NUMERIC')).toEqual({
      series: 'NUMERIC',
      sequence: 228,
      number: '#228',
    });
    expect((await next('PM')).number).toBe('PM10');
    expect((await next('J')).number).toBe('J01');
    await asAdmin(api().get(`${DISCS}/next-number?series=X`)).expect(400);
    await asAdmin(api().get(`${DISCS}/next-number`)).expect(400);
  });

  it('assigns a number, then the suggestion moves on within that series only', async () => {
    const res = await assign(ids[0], 'NUMERIC', 228).expect(200);
    expect(res.body.number).toBe('#228');
    expect((await next('NUMERIC')).number).toBe('#229');
    expect((await next('PM')).number).toBe('PM10');
    expect(
      (await asAdmin(api().get(`${DISCS}?unnumbered=true`)).expect(200)).body,
    ).toHaveLength(7);
  });

  it('refuses a repeated number in the same series, even if its disc was retired', async () => {
    await e2e.prisma.disc.update({
      where: { id: ids[0] },
      data: { status: 'RETIRED' },
    });
    const res = await assign(ids[1], 'NUMERIC', 228).expect(409);
    expect(res.body.code).toBe('NUMBER_TAKEN');
    expect((await next('NUMERIC')).number).toBe('#229'); // el número del retirado sigue contando
  });

  it('allows the same sequence in a different series', async () => {
    expect((await assign(ids[1], 'PM', 10).expect(200)).body.number).toBe(
      'PM10',
    );
    expect((await assign(ids[2], 'J', 10).expect(200)).body.number).toBe('J10');
  });

  it('does not renumber, does not number unavailable discs and validates the body', async () => {
    expect((await assign(ids[1], 'PM', 11).expect(409)).body.code).toBe(
      'DISC_ALREADY_NUMBERED',
    );
    expect((await assign(ids[0], 'NUMERIC', 300).expect(422)).body.code).toBe(
      'DISC_NOT_AVAILABLE',
    ); // retirado
    await assign(ids[3], 'PM', 0).expect(400);
    await assign(ids[3], 'PM', 1.5).expect(400);
    await assign(ids[3], 'ZZ', 5).expect(400);
    await assign('123e4567-e89b-12d3-a456-426614174000', 'PM', 50).expect(404);
  });

  it('concurrency: two simultaneous assignments of the same number — exactly one wins', async () => {
    const statuses = (
      await Promise.all([assign(ids[3], 'J', 50), assign(ids[4], 'J', 50)])
    )
      .map((r) => r.status)
      .sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    expect(
      await e2e.prisma.disc.count({ where: { series: 'J', sequence: 50 } }),
    ).toBe(1);
  });

  it('concurrency: the same disc numbered twice at once ends with one number', async () => {
    const statuses = (
      await Promise.all([assign(ids[5], 'PM', 60), assign(ids[5], 'PM', 61)])
    )
      .map((r) => r.status)
      .sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);
    const disc = await e2e.prisma.disc.findUniqueOrThrow({
      where: { id: ids[5] },
    });
    expect(disc.series).toBe('PM');
    expect([60, 61]).toContain(disc.sequence);
  });

  it('filters by status and reference', async () => {
    const retired = (
      await asAdmin(api().get(`${DISCS}?status=RETIRED`)).expect(200)
    ).body;
    expect(retired.map((d: { id: string }) => d.id)).toEqual([ids[0]]);
    await asAdmin(api().get(`${DISCS}?status=NOPE`)).expect(400);
  });

  it('historical codes: stored apart from the numbers, unique, and ignored by the suggestion', async () => {
    const code = (id: string, value: string | null) =>
      asAdmin(api().put(`${DISCS}/${id}/historical-code`)).send({
        code: value,
      });
    const before = {
      numeric: await next('NUMERIC'),
      pm: await next('PM'),
      j: await next('J'),
    };
    const set = await code(ids[6], '  #191jg ').expect(200);
    expect(set.body).toMatchObject({ historicalCode: '#191JG', number: null });
    expect((await code(ids[7], '#191JG').expect(409)).body.code).toBe(
      'HISTORICAL_CODE_TAKEN',
    );
    await code(ids[7], '122 PMMA').expect(200);
    // no movió ninguna serie
    expect(await next('NUMERIC')).toEqual(before.numeric);
    expect(await next('PM')).toEqual(before.pm);
    expect(await next('J')).toEqual(before.j);
    // se puede quitar y reutilizar en otro disco
    expect(
      (await code(ids[6], null).expect(200)).body.historicalCode,
    ).toBeNull();
    await code(ids[7], '#191JG').expect(200);
    await asAdmin(api().put(`${DISCS}/${ids[6]}/historical-code`))
      .send({})
      .expect(400);
    await code('123e4567-e89b-12d3-a456-426614174000', 'X1').expect(404);
  });

  describe('delivery', () => {
    let edgar: string;
    const deliver = (id: string, recipientId: string) =>
      asAdmin(api().post(`${DISCS}/${id}/delivery`)).send({ recipientId });
    const stock = async () =>
      (
        (await asAdmin(api().get('/api/inventory/stock')).expect(200)).body as {
          available: number;
          inUse: number;
        }[]
      )[0];

    beforeAll(async () => {
      edgar = (
        await e2e.prisma.user.findUniqueOrThrow({
          where: { email: 'tech@test.lab' },
        })
      ).id;
    });

    it('delivers a numbered disc: in use, stock moves, and the use period records who, when and to whom', async () => {
      const before = await stock();
      const numbered = (
        await e2e.prisma.disc.findMany({
          where: { status: 'AVAILABLE', series: { not: null } },
          take: 1,
        })
      )[0];
      const res = await deliver(numbered.id, edgar).expect(201);
      expect(res.body).toMatchObject({
        discId: numbered.id,
        status: 'IN_USE',
        recipient: 'Tech',
      });
      expect(keysOf(res.body)).toEqual([
        'deliveredAt',
        'discId',
        'number',
        'recipient',
        'status',
      ]);

      const after = await stock();
      expect(after.available).toBe(before.available - 1);
      expect(after.inUse).toBe(before.inUse + 1);

      const uses = await e2e.prisma.discUse.findMany({
        where: { discId: numbered.id },
        include: { deliveredBy: true },
      });
      expect(uses).toHaveLength(1);
      expect(uses[0]).toMatchObject({ recipientId: edgar, endedAt: null });
      expect(uses[0].deliveredBy.email).toBe('admin@test.lab'); // quien entrega es quien hace la petición
    });

    it('refuses an unnumbered disc, an invalid recipient and an unknown disc', async () => {
      const unnumbered = (
        await e2e.prisma.disc.findFirstOrThrow({
          where: { series: null, status: 'AVAILABLE' },
        })
      ).id;
      expect((await deliver(unnumbered, edgar).expect(422)).body.code).toBe(
        'DISC_NOT_NUMBERED',
      );
      const numbered = (
        await e2e.prisma.disc.findFirstOrThrow({
          where: { series: { not: null }, status: 'AVAILABLE' },
        })
      ).id;
      const admin = (
        await e2e.prisma.user.findUniqueOrThrow({
          where: { email: 'admin@test.lab' },
        })
      ).id;
      expect((await deliver(numbered, admin).expect(422)).body.code).toBe(
        'RECIPIENT_INVALID',
      );
      expect(
        (
          await deliver(
            numbered,
            '123e4567-e89b-12d3-a456-426614174000',
          ).expect(422)
        ).body.code,
      ).toBe('RECIPIENT_INVALID');
      await deliver('123e4567-e89b-12d3-a456-426614174000', edgar).expect(404);
      await asAdmin(api().post(`${DISCS}/${numbered}/delivery`))
        .send({})
        .expect(400);
      expect(
        await e2e.prisma.discUse.count({ where: { discId: numbered } }),
      ).toBe(0);
    });

    it('only an available disc: a delivered one cannot be delivered again', async () => {
      const used = (await e2e.prisma.discUse.findFirstOrThrow()).discId;
      expect((await deliver(used, edgar).expect(422)).body.code).toBe(
        'DISC_NOT_AVAILABLE',
      );
    });

    it('technicians cannot deliver (403)', async () => {
      const id = (
        await e2e.prisma.disc.findFirstOrThrow({
          where: { series: { not: null }, status: 'AVAILABLE' },
        })
      ).id;
      await e2e
        .asTech(api().post(`${DISCS}/${id}/delivery`))
        .send({ recipientId: edgar })
        .expect(403);
    });

    it('concurrency: two simultaneous deliveries of the same disc — one wins, one use period, no half state', async () => {
      const id = (
        await e2e.prisma.disc.findFirstOrThrow({
          where: { series: { not: null }, status: 'AVAILABLE' },
        })
      ).id;
      const statuses = (
        await Promise.all([deliver(id, edgar), deliver(id, edgar)])
      )
        .map((r) => r.status)
        .sort((a, b) => a - b);
      expect(statuses[0]).toBe(201);
      expect([409, 422]).toContain(statuses[1]); // 409 si ambas pasaron la lectura; 422 si la segunda ya la vio en uso
      expect(await e2e.prisma.discUse.count({ where: { discId: id } })).toBe(1);
      expect(
        (await e2e.prisma.disc.findUniqueOrThrow({ where: { id } })).status,
      ).toBe('IN_USE');
    });
  });

  describe('return', () => {
    const today = () => localDay(new Date(), 'America/Bogota');
    const giveBack = (id: string, body: object) =>
      asAdmin(api().post(`${DISCS}/${id}/return`)).send(body);
    const stockRow = async () =>
      (
        (await asAdmin(api().get('/api/inventory/stock')).expect(200)).body as {
          available: number;
          inUse: number;
          retired: number;
        }[]
      )[0];
    /** Entrega un disco disponible (si ninguno tiene número aún, numera uno antes: Camila lo asigna primero). */
    const deliverOne = async () => {
      let disc = await e2e.prisma.disc.findFirst({
        where: { status: 'AVAILABLE', series: { not: null } },
      });
      if (!disc) {
        const bare = await e2e.prisma.disc.findFirstOrThrow({
          where: { status: 'AVAILABLE', series: null },
        });
        const suggestion = await next('J');
        await assign(bare.id, 'J', suggestion.sequence).expect(200);
        disc = await e2e.prisma.disc.findUniqueOrThrow({
          where: { id: bare.id },
        });
      }
      const edgar = (
        await e2e.prisma.user.findUniqueOrThrow({
          where: { email: 'tech@test.lab' },
        })
      ).id;
      await asAdmin(api().post(`${DISCS}/${disc.id}/delivery`))
        .send({ recipientId: edgar })
        .expect(201);
      return disc;
    };

    it('exhausted: needs the end date, retires the disc and the stock does not get it back', async () => {
      const disc = await deliverOne();
      const before = await stockRow();
      await giveBack(disc.id, { outcome: 'EXHAUSTED' }).expect(400); // sin fecha final
      await giveBack(disc.id, { endDate: today() }).expect(400); // sin resultado
      const res = await giveBack(disc.id, {
        endDate: today(),
        outcome: 'EXHAUSTED',
      }).expect(201);
      expect(res.body).toMatchObject({
        discId: disc.id,
        status: 'RETIRED',
        outcome: 'EXHAUSTED',
        endDate: today(),
      });
      expect(keysOf(res.body)).toEqual([
        'discId',
        'endDate',
        'number',
        'outcome',
        'status',
      ]);

      const after = await stockRow();
      expect(after.inUse).toBe(before.inUse - 1);
      expect(after.retired).toBe(before.retired + 1);
      expect(after.available).toBe(before.available);
      const use = await e2e.prisma.discUse.findFirstOrThrow({
        where: { discId: disc.id },
        include: { returnedBy: true },
      });
      expect(use).toMatchObject({ outcome: 'EXHAUSTED' });
      expect(use.endedAt?.toISOString().slice(0, 10)).toBe(today());
      expect(use.returnedBy?.email).toBe('admin@test.lab');
      // un retirado no se puede entregar otra vez ni devolver de nuevo
      await asAdmin(api().post(`${DISCS}/${disc.id}/delivery`))
        .send({ recipientId: use.recipientId })
        .expect(422);
      expect(
        (
          await giveBack(disc.id, {
            endDate: today(),
            outcome: 'EXHAUSTED',
          }).expect(422)
        ).body.code,
      ).toBe('DISC_NOT_IN_USE');
    });

    it('reusable: back to available with the same number, and the next delivery opens a second period', async () => {
      const disc = await deliverOne();
      const res = await giveBack(disc.id, {
        endDate: today(),
        outcome: 'REUSABLE',
      }).expect(201);
      expect(res.body.status).toBe('AVAILABLE');
      const again = await asAdmin(api().get(`${DISCS}/${disc.id}`)).expect(200);
      expect(again.body.number).toBe(res.body.number); // mismo número, ninguno nuevo
      const edgar = (
        await e2e.prisma.user.findUniqueOrThrow({
          where: { email: 'tech@test.lab' },
        })
      ).id;
      await asAdmin(api().post(`${DISCS}/${disc.id}/delivery`))
        .send({ recipientId: edgar })
        .expect(201);
      const uses = await e2e.prisma.discUse.findMany({
        where: { discId: disc.id },
        orderBy: { deliveredAt: 'asc' },
      });
      expect(uses).toHaveLength(2);
      expect(uses[0].outcome).toBe('REUSABLE');
      expect(uses[1].endedAt).toBeNull(); // el segundo periodo está abierto

      // la ficha: su ingreso y los dos periodos, el abierto primero, con nombres
      const history = (
        await asAdmin(api().get(`${DISCS}/${disc.id}/history`)).expect(200)
      ).body;
      expect(history.intake).toMatchObject({
        supplier: 'Dental Mayor',
        invoiceNumber: 'D-1',
      });
      expect(history.uses).toHaveLength(2);
      expect(history.uses[0]).toMatchObject({ endedOn: null, outcome: null });
      expect(history.uses[1]).toMatchObject({
        endedOn: today(),
        outcome: 'REUSABLE',
      });
      expect(typeof history.uses[1].recipient).toBe('string');
      await e2e.asTech(api().get(`${DISCS}/${disc.id}/history`)).expect(403);
      await asAdmin(
        api().get(`${DISCS}/00000000-0000-4000-8000-000000000000/history`),
      ).expect(404);
    });

    it('rejects a date before the delivery or in the future, an available disc and technicians', async () => {
      const disc = await e2e.prisma.discUse.findFirstOrThrow({
        where: { endedAt: null },
      });
      expect(
        (
          await giveBack(disc.discId, {
            endDate: '2000-01-01',
            outcome: 'EXHAUSTED',
          }).expect(422)
        ).body.code,
      ).toBe('END_DATE_BEFORE_DELIVERY');
      expect(
        (
          await giveBack(disc.discId, {
            endDate: '2999-01-01',
            outcome: 'EXHAUSTED',
          }).expect(422)
        ).body.code,
      ).toBe('END_DATE_IN_FUTURE');
      const available = await e2e.prisma.disc.findFirstOrThrow({
        where: { status: 'AVAILABLE' },
      });
      expect(
        (
          await giveBack(available.id, {
            endDate: today(),
            outcome: 'REUSABLE',
          }).expect(422)
        ).body.code,
      ).toBe('DISC_NOT_IN_USE');
      await e2e
        .asTech(api().post(`${DISCS}/${disc.discId}/return`))
        .send({ endDate: today(), outcome: 'REUSABLE' })
        .expect(403);
      await giveBack('123e4567-e89b-12d3-a456-426614174000', {
        endDate: today(),
        outcome: 'REUSABLE',
      }).expect(404);
      expect(
        (
          await e2e.prisma.disc.findUniqueOrThrow({
            where: { id: disc.discId },
          })
        ).status,
      ).toBe('IN_USE'); // nada cambió
    });

    it('concurrency: two simultaneous returns of the same disc — one wins and the period closes once', async () => {
      const disc = await deliverOne();
      const statuses = (
        await Promise.all([
          giveBack(disc.id, { endDate: today(), outcome: 'EXHAUSTED' }),
          giveBack(disc.id, { endDate: today(), outcome: 'REUSABLE' }),
        ])
      )
        .map((r) => r.status)
        .sort((a, b) => a - b);
      expect(statuses[0]).toBe(201);
      expect([409, 422]).toContain(statuses[1]);
      const uses = await e2e.prisma.discUse.findMany({
        where: { discId: disc.id },
      });
      expect(uses).toHaveLength(1);
      const final = await e2e.prisma.disc.findUniqueOrThrow({
        where: { id: disc.id },
      });
      // el estado final coincide con el resultado que quedó registrado (nunca uno a medias)
      expect(final.status).toBe(
        uses[0].outcome === 'EXHAUSTED' ? 'RETIRED' : 'AVAILABLE',
      );
    });
  });

  describe('number correction', () => {
    const correct = (id: string, body: object) =>
      asAdmin(api().put(`${DISCS}/${id}/number/correction`)).send(body);
    /** Disco propio de cada prueba (así no dependen de lo que dejaron las otras); `sequence` null = sin número. */
    const fresh = async (sequence: number | null) => {
      const base = await e2e.prisma.disc.findFirstOrThrow();
      return e2e.prisma.disc.create({
        data: {
          referenceId: base.referenceId,
          intakeId: base.intakeId,
          series: sequence === null ? null : 'NUMERIC',
          sequence,
        },
      });
    };
    it('says beforehand whether a number is free, taken or burned (admin only)', async () => {
      const taken = await fresh(8101);
      await correct(taken.id, {
        series: 'NUMERIC',
        sequence: 8102,
        reason: 'Se escribió mal',
      }).expect(200);
      const check = (q: string) =>
        asAdmin(api().get(`${DISCS}/number-availability?${q}`));
      expect(
        (await check('series=NUMERIC&sequence=8103').expect(200)).body,
      ).toEqual({
        series: 'NUMERIC',
        sequence: 8103,
        number: '#8103',
        available: true,
        reason: null,
      });
      expect(
        (await check('series=NUMERIC&sequence=8102').expect(200)).body,
      ).toMatchObject({ available: false, reason: 'TAKEN' });
      expect(
        (await check('series=NUMERIC&sequence=8101').expect(200)).body,
      ).toMatchObject({ available: false, reason: 'BURNED' });
      await check('series=NUMERIC&sequence=0').expect(400);
      await check('series=X&sequence=1').expect(400);
      await e2e
        .asTech(
          api().get(`${DISCS}/number-availability?series=NUMERIC&sequence=1`),
        )
        .expect(403);
    });

    it('moves to a free number, burns the old one with reason, who and when, and keeps the disc id', async () => {
      const disc = await fresh(8001);
      const res = await correct(disc.id, {
        series: 'NUMERIC',
        sequence: 5000,
        reason: 'Se escribió mal',
      }).expect(200);
      expect(res.body).toMatchObject({ id: disc.id, number: '#5000' });
      const burned = await e2e.prisma.burnedNumber.findUniqueOrThrow({
        where: {
          series_sequence: { series: 'NUMERIC', sequence: disc.sequence! },
        },
        include: { burnedBy: true },
      });
      expect(burned).toMatchObject({
        discId: disc.id,
        reason: 'Se escribió mal',
      });
      expect(burned.burnedBy.email).toBe('admin@test.lab');
      // el mismo disco (mismo id) sigue siendo el que tiene sus fresados y periodos de uso
      expect(
        (await e2e.prisma.disc.findUniqueOrThrow({ where: { id: disc.id } }))
          .sequence,
      ).toBe(5000);
    });

    it('never reuses a burned number, and the suggestion skips it', async () => {
      const burned = await e2e.prisma.burnedNumber.findFirstOrThrow();
      const other = await fresh(8002);
      expect(
        (
          await correct(other.id, {
            series: 'NUMERIC',
            sequence: burned.sequence,
            reason: 'Probar quemado',
          }).expect(409)
        ).body.code,
      ).toBe('NUMBER_BURNED');
      const unnumbered = await fresh(null);
      expect(
        (await assign(unnumbered.id, 'NUMERIC', burned.sequence).expect(409))
          .body.code,
      ).toBe('NUMBER_BURNED');
      // corregir el disco más alto deja su número quemado y la sugerencia sigue más allá
      const top = await fresh(9500);
      await correct(top.id, {
        series: 'NUMERIC',
        sequence: 1,
        reason: 'Bajar el número',
      }).expect(200);
      const next = (
        await asAdmin(api().get(`${DISCS}/next-number?series=NUMERIC`)).expect(
          200,
        )
      ).body;
      expect(next.sequence).toBeGreaterThan(top.sequence!);
    });

    it("refuses another disc's number, a missing reason, the same number, an unnumbered disc and technicians", async () => {
      const [a, b] = [await fresh(8003), await fresh(8004)];
      expect(
        (
          await correct(a.id, {
            series: 'NUMERIC',
            sequence: b.sequence,
            reason: 'Quiero ese',
          }).expect(409)
        ).body.code,
      ).toBe('NUMBER_TAKEN');
      await correct(a.id, { series: 'NUMERIC', sequence: 6000 }).expect(400);
      await correct(a.id, {
        series: 'NUMERIC',
        sequence: 6000,
        reason: ' ',
      }).expect(400);
      expect(
        (
          await correct(a.id, {
            series: 'NUMERIC',
            sequence: a.sequence,
            reason: 'Sin cambio',
          }).expect(422)
        ).body.code,
      ).toBe('NUMBER_UNCHANGED');
      const bare = await fresh(null);
      expect(
        (
          await correct(bare.id, {
            series: 'NUMERIC',
            sequence: 6001,
            reason: 'Sin número',
          }).expect(422)
        ).body.code,
      ).toBe('DISC_NOT_NUMBERED');
      await e2e
        .asTech(api().put(`${DISCS}/${a.id}/number/correction`))
        .send({ series: 'NUMERIC', sequence: 6002, reason: 'No puedo' })
        .expect(403);
      expect(
        (await e2e.prisma.disc.findUniqueOrThrow({ where: { id: a.id } }))
          .sequence,
      ).toBe(a.sequence); // nada cambió
    });

    it('works on a disc in use and keeps its use period linked', async () => {
      const disc = await fresh(8005);
      const edgar = (
        await e2e.prisma.user.findUniqueOrThrow({
          where: { email: 'tech@test.lab' },
        })
      ).id;
      await asAdmin(api().post(`${DISCS}/${disc.id}/delivery`))
        .send({ recipientId: edgar })
        .expect(201);
      const use = await e2e.prisma.discUse.findFirstOrThrow({
        where: { discId: disc.id },
      });
      await correct(use.discId, {
        series: 'J',
        sequence: 77,
        reason: 'Era de la clínica',
      }).expect(200);
      const after = await e2e.prisma.discUse.findUniqueOrThrow({
        where: { id: use.id },
        include: { disc: true },
      });
      expect(after.disc).toMatchObject({
        id: use.discId,
        series: 'J',
        sequence: 77,
        status: 'IN_USE',
      });
    });

    it('concurrency: two discs corrected to the same free number — one wins, the other conflicts', async () => {
      const [a, b] = [await fresh(8006), await fresh(8007)];
      const statuses = (
        await Promise.all([
          correct(a.id, {
            series: 'NUMERIC',
            sequence: 7000,
            reason: 'Carrera uno',
          }),
          correct(b.id, {
            series: 'NUMERIC',
            sequence: 7000,
            reason: 'Carrera dos',
          }),
        ])
      )
        .map((r) => r.status)
        .sort((x, y) => x - y);
      expect(statuses).toEqual([200, 409]);
      expect(
        await e2e.prisma.disc.count({
          where: { series: 'NUMERIC', sequence: 7000 },
        }),
      ).toBe(1);
    });
  });

  describe('historical disc', () => {
    let referenceId: string;
    const register = (body: object) =>
      asAdmin(api().post(`${DISCS}/historical`)).send({
        referenceId,
        area: 'LAB',
        status: 'IN_USE',
        ...body,
      });
    const available = async () =>
      (await asAdmin(api().get('/api/inventory/stock')).expect(200)).body[0]
        .available as number;

    beforeAll(async () => {
      referenceId = (await asAdmin(api().get(`${DISCS}/${ids[0]}`)).expect(200))
        .body.referenceId;
    });

    it('is registered without intake, adds no stock and leaves its trace', async () => {
      const before = await available();
      const { body } = await register({
        number: { series: 'NUMERIC', sequence: 160 },
        deliveredOn: '2026-10-01',
        notes: 'Estaba en la fresadora',
      }).expect(201);
      expect(body).toMatchObject({ number: '#160', status: 'IN_USE' });
      expect(await available()).toBe(before);
      const history = await asAdmin(
        api().get(`${DISCS}/${body.id}/history`),
      ).expect(200);
      expect(history.body).toEqual({
        intake: null,
        historical: {
          area: 'LAB',
          deliveredOn: '2026-10-01',
          endedOn: null,
          notes: 'Estaba en la fresadora',
        },
        uses: [],
      });
      expect(
        await e2e.prisma.auditEntry.count({
          where: { entityId: body.id, action: 'DISC_HISTORICAL_REGISTERED' },
        }),
      ).toBe(1);

      const giveBack = (endDate: string) =>
        asAdmin(api().post(`${DISCS}/${body.id}/return`)).send({
          endDate,
          outcome: 'EXHAUSTED',
        });
      expect((await giveBack('2026-09-30').expect(422)).body.code).toBe(
        'END_DATE_BEFORE_DELIVERY',
      );
      expect((await giveBack('2026-10-20').expect(201)).body.status).toBe(
        'RETIRED',
      );
    });

    it('rejects a repeated number or code, an unknown reference and technicians', async () => {
      const number = { series: 'NUMERIC', sequence: 160 };
      expect((await register({ number }).expect(409)).body.code).toBe(
        'NUMBER_TAKEN',
      );
      await register({ code: 'ZR-00160', status: 'RETIRED' }).expect(201);
      expect((await register({ code: 'zr-00160' }).expect(409)).body.code).toBe(
        'HISTORICAL_CODE_TAKEN',
      );
      await register({
        code: 'ZR-2',
        referenceId: '00000000-0000-4000-8000-000000000000',
      }).expect(404);
      await e2e.asTech(api().post(`${DISCS}/historical`)).expect(403);
    });
  });
});
