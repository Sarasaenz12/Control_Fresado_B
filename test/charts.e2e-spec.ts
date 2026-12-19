import { startE2eApp } from './helpers/e2e-app.js';

const CHARTS = '/api/charts';
const chart = {
  name: 'Piezas por área',
  metric: 'VALID_PIECES',
  dimension: 'AREA',
  chartType: 'PIE',
};

describe('Mis gráficas (e2e)', () => {
  let e2e: Awaited<ReturnType<typeof startE2eApp>>;
  const api = () => e2e.api();

  beforeAll(async () => {
    e2e = await startE2eApp();
  });
  afterAll(() => e2e.close());

  it('Camila guarda, lista, edita y borra sus gráficas', async () => {
    const created = await e2e
      .asAdmin(api().post(CHARTS))
      .send(chart)
      .expect(201);
    expect(created.body).toMatchObject({ ...chart, id: expect.any(String) });
    const id = created.body.id as string;

    const list = await e2e.asAdmin(api().get(CHARTS)).expect(200);
    expect(list.body.map((c: { id: string }) => c.id)).toEqual([id]);

    const edited = await e2e
      .asAdmin(api().patch(`${CHARTS}/${id}`))
      .send({ metric: 'AVAILABLE_DISCS', dimension: 'MATERIAL' })
      .expect(200);
    expect(edited.body).toMatchObject({
      name: chart.name,
      metric: 'AVAILABLE_DISCS',
      dimension: 'MATERIAL',
    });

    await e2e.asAdmin(api().delete(`${CHARTS}/${id}`)).expect(204);
    await e2e.asAdmin(api().get(CHARTS)).expect(200, []);
    const gone = await e2e.asAdmin(api().delete(`${CHARTS}/${id}`)).expect(404);
    expect(gone.body.code).toBe('CHART_NOT_FOUND');
  });

  it('rechaza una agrupación que la métrica no tiene y los datos inválidos', async () => {
    const wrong = await e2e
      .asAdmin(api().post(CHARTS))
      .send({ ...chart, metric: 'AVAILABLE_DISCS', dimension: 'MONTH' })
      .expect(422);
    expect(wrong.body.code).toBe('CHART_INVALID_DIMENSION');
    const invalid = await e2e
      .asAdmin(api().post(CHARTS))
      .send({ ...chart, name: '', chartType: 'RADAR' })
      .expect(400);
    expect(invalid.body.code).toBe('VALIDATION');
  });

  it('Edgar no tiene gráficas (solo ve el tablero de producción)', async () => {
    await e2e.asTech(api().get(CHARTS)).expect(403);
  });
});
