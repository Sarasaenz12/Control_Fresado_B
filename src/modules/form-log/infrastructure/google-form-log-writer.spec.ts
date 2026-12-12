import { generateKeyPairSync } from 'node:crypto';
import { UpstreamUnavailable } from '../../../common/errors/domain-error.js';
import { GoogleFormLogWriter } from './google-form-log-writer.js';

const pem = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .privateKey.export({ type: 'pkcs8', format: 'pem' })
  .toString();

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const make = (fetchFn: typeof fetch) =>
  new GoogleFormLogWriter(
    {
      sheetId: 'SHEET',
      tab: 'Respuestas de formulario 1',
      clientEmail: 'bot@p.iam.gserviceaccount.com',
      privateKey: pem,
    },
    fetchFn,
    () => 1_000_000,
  );

const rows = [
  { key: 'VERIFICATION:v1', cells: ['a', 'b'] },
  { key: 'VERIFICATION:v2', cells: ['c', 'd'] },
];

function fakeGoogle(existingKeys: string[], appendStatus = 200) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchFn = ((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.startsWith('https://oauth2.googleapis.com/token'))
      return json({ access_token: 'tok', expires_in: 3600 });
    if (url.includes(':append')) return json({}, appendStatus);
    return json({ values: [existingKeys] });
  }) as unknown as typeof fetch;
  return { fetchFn, calls };
}

describe('GoogleFormLogWriter', () => {
  it('appends the rows with their key in column S, as typed values, using a write scope', async () => {
    const { fetchFn, calls } = fakeGoogle([]);
    await make(fetchFn).appendMissing(rows);

    const append = calls.find((c) => c.url.includes(':append'))!;
    expect(append.url).toContain('valueInputOption=USER_ENTERED');
    expect(append.url).toContain('insertDataOption=INSERT_ROWS');
    expect(JSON.parse(append.init?.body as string).values).toEqual([
      ['a', 'b', 'VERIFICATION:v1'],
      ['c', 'd', 'VERIFICATION:v2'],
    ]);
    expect((append.init!.headers as Record<string, string>).authorization).toBe(
      'Bearer tok',
    );
    const assertion = new URLSearchParams(calls[0].init?.body as string).get(
      'assertion',
    )!;
    const claims = JSON.parse(
      Buffer.from(assertion.split('.')[1], 'base64url').toString(),
    );
    expect(claims.scope).toBe('https://www.googleapis.com/auth/spreadsheets');
  });

  it('skips the keys already in the sheet, and writes nothing when all are there', async () => {
    const some = fakeGoogle(['VERIFICATION:v1']);
    await make(some.fetchFn).appendMissing(rows);
    expect(
      JSON.parse(
        some.calls.find((c) => c.url.includes(':append'))!.init!.body as string,
      ).values,
    ).toEqual([['c', 'd', 'VERIFICATION:v2']]);

    const all = fakeGoogle(['VERIFICATION:v1', 'VERIFICATION:v2']);
    await make(all.fetchFn).appendMissing(rows);
    expect(all.calls.some((c) => c.url.includes(':append'))).toBe(false);
  });

  it('turns any Google failure into UpstreamUnavailable without leaking details', async () => {
    const failed = fakeGoogle([], 500);
    const error = await make(failed.fetchFn)
      .appendMissing(rows)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UpstreamUnavailable);
    expect(JSON.stringify(error)).not.toContain('500');
    const down = (() =>
      Promise.reject(new Error('boom'))) as unknown as typeof fetch;
    await expect(make(down).appendMissing(rows)).rejects.toBeInstanceOf(
      UpstreamUnavailable,
    );
  });
});
