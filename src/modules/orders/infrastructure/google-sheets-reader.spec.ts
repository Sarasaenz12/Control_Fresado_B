import { generateKeyPairSync, createVerify } from 'node:crypto';
import { UpstreamUnavailable } from '../../../common/errors/domain-error.js';
import { GoogleSheetsReader } from './google-sheets-reader.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const make = (fetchFn: typeof fetch, key = pem) =>
  new GoogleSheetsReader(
    {
      sheetId: 'SHEET',
      tab: 'Órdenes',
      clientEmail: 'bot@proyecto.iam.gserviceaccount.com',
      privateKey: key,
    },
    fetchFn,
    () => 1_000_000,
  );

describe('GoogleSheetsReader', () => {
  it('signs a service-account assertion, exchanges it for a token and reads the tab', async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchFn = ((url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return url.startsWith('https://oauth2.googleapis.com/token')
        ? json({ access_token: 'tok', expires_in: 3600 })
        : json({ values: [['a', 'b'], ['1']] });
    }) as unknown as typeof fetch;

    expect(await make(fetchFn).read()).toEqual([['a', 'b'], ['1']]);

    const form = new URLSearchParams(calls[0].init?.body as string);
    expect(form.get('grant_type')).toBe(
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    );
    const [head, claims, signature] = form.get('assertion')!.split('.');
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    });
    expect(
      JSON.parse(Buffer.from(claims, 'base64url').toString()),
    ).toMatchObject({
      iss: 'bot@proyecto.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1000,
    });
    const verifier = createVerify('RSA-SHA256').update(`${head}.${claims}`);
    expect(
      verifier.verify(publicKey, Buffer.from(signature, 'base64url')),
    ).toBe(true);

    expect(calls[1].url).toBe(
      'https://sheets.googleapis.com/v4/spreadsheets/SHEET/values/%C3%93rdenes?majorDimension=ROWS',
    );
    const headers = calls[1].init?.headers as Record<string, string>;
    expect(headers.authorization).toBe('Bearer tok');
  });

  it('accepts a private key whose line breaks arrive escaped as \\n (typical in env vars)', async () => {
    const fetchFn = ((url: string) =>
      url.startsWith('https://oauth2')
        ? json({ access_token: 't', expires_in: 3600 })
        : json({ values: [] })) as unknown as typeof fetch;
    expect(await make(fetchFn, pem.replace(/\n/g, '\\n')).read()).toEqual([]);
  });

  it('reuses the token while it is valid', async () => {
    let tokens = 0;
    const fetchFn = ((url: string) => {
      if (url.startsWith('https://oauth2')) {
        tokens += 1;
        return json({ access_token: 't', expires_in: 3600 });
      }
      return json({ values: [['x']] });
    }) as unknown as typeof fetch;
    const reader = make(fetchFn);
    await reader.read();
    await reader.read();
    expect(tokens).toBe(1);
  });

  it('an empty tab is an empty table', async () => {
    const fetchFn = ((url: string) =>
      url.startsWith('https://oauth2')
        ? json({ access_token: 't', expires_in: 3600 })
        : json({})) as unknown as typeof fetch;
    expect(await make(fetchFn).read()).toEqual([]);
  });

  it.each([
    [
      'the token is refused',
      (url: string) =>
        url.startsWith('https://oauth2') ? json({}, 401) : json({}),
    ],
    [
      'the sheet is refused',
      (url: string) =>
        url.startsWith('https://oauth2')
          ? json({ access_token: 't', expires_in: 60 })
          : json({}, 403),
    ],
    ['the network fails', () => Promise.reject(new Error('ECONNRESET'))],
  ])(
    'turns a Google failure into UpstreamUnavailable without leaking details when %s',
    async (_n, behavior) => {
      const fetchFn = ((url: string) =>
        behavior(url)) as unknown as typeof fetch;
      const error = await make(fetchFn)
        .read()
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UpstreamUnavailable);
      expect(String((error as Error).message)).not.toContain('PRIVATE');
    },
  );
});
