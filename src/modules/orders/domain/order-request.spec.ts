import {
  findConsentProblem,
  findOrderFileProblem,
  neutralFileName,
} from './order-request.js';

const MAX = 1024;

/** STL binario con `triangles` triángulos declarados y `real` escritos. */
const stl = (triangles: number, real = triangles) => {
  const bytes = Buffer.alloc(84 + real * 50);
  bytes.writeUInt32LE(triangles, 80);
  return bytes;
};
const codeOf = (name: string, bytes: Uint8Array) =>
  findOrderFileProblem({ name, bytes }, MAX)?.code ?? null;

describe('findConsentProblem', () => {
  const ana = { name: 'Paciente Demo', identification: null };
  it('asks for the consent when a patient is written or changed', () => {
    expect(findConsentProblem(null, ana, false)?.code).toBe(
      'PATIENT_CONSENT_REQUIRED',
    );
    expect(
      findConsentProblem(ana, { ...ana, identification: '000' }, false),
    ).not.toBeNull();
    expect(findConsentProblem(null, ana, true)).toBeNull();
  });
  it('does not ask when the patient stays the same or is removed', () => {
    expect(findConsentProblem(ana, { ...ana }, false)).toBeNull();
    expect(findConsentProblem(ana, null, false)).toBeNull();
  });
});

describe('findOrderFileProblem', () => {
  it.each([
    ['escaneo.STL', stl(2)],
    ['texto.stl', Buffer.from('solid demo')],
    ['escaneo.ply', Buffer.from('ply\n')],
    ['escaneo.obj', Buffer.from('v 0 0 0')],
    ['caso.zip', Buffer.from('PK..')],
    ['orden.pdf', Buffer.from('%PDF-1.7')],
    ['foto.png', Buffer.from('\x89PNG', 'latin1')],
    ['foto.JPG', Buffer.from([0xff, 0xd8, 0xff])],
    ['foto.webp', Buffer.from('RIFF0000WEBP')],
    ['foto.heic', Buffer.from('0000ftypheic')],
  ])('accepts %s', (name, bytes) => {
    expect(codeOf(name, bytes)).toBeNull();
  });

  it.each([
    ['vacio.stl', Buffer.alloc(0), 'ORDER_FILE_EMPTY'],
    ['grande.obj', Buffer.alloc(MAX + 1), 'ORDER_FILE_TOO_LARGE'],
    ['programa.exe', Buffer.from('MZ'), 'ORDER_FILE_TYPE_INVALID'],
    ['constructor', Buffer.from('x'), 'ORDER_FILE_TYPE_INVALID'],
    ['cortado.stl', stl(10, 3), 'ORDER_FILE_DAMAGED'],
    ['corto.stl', Buffer.from('abc'), 'ORDER_FILE_DAMAGED'],
    ['disfrazado.pdf', Buffer.from('MZ'), 'ORDER_FILE_DAMAGED'],
  ])('rejects %s', (name, bytes, code) => {
    expect(codeOf(name, bytes)).toBe(code);
  });
});

it('neutralFileName keeps only the order, the position and the extension', () => {
  expect(neutralFileName('D001', 2, 'Paciente Demo.STL')).toBe(
    'D001-archivo-2.stl',
  );
});
