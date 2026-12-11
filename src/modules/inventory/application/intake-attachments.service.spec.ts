import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import { IntakeAttachmentsService } from './intake-attachments.service.js';
import {
  InMemoryIntakes,
  InMemoryStorage,
} from './testing/in-memory-repositories.js';

const pdf = Buffer.from('%PDF-1.7 factura');
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);

async function setup(maxBytes = 1000) {
  const intakes = new InMemoryIntakes();
  const storage = new InMemoryStorage();
  const intake = await intakes.create({
    supplierId: 's',
    invoiceNumber: 'F-1',
    date: '2026-12-10',
    items: [],
  });
  return {
    service: new IntakeAttachmentsService(intakes, storage, maxBytes),
    intakes,
    storage,
    intake,
  };
}

describe('IntakeAttachmentsService', () => {
  it('stores the file under a server-made key and records its description', async () => {
    const { service, storage, intake } = await setup();
    const meta = await service.attach(intake.id, {
      name: '../../factura 1.pdf',
      bytes: pdf,
    });
    expect(meta).toEqual({
      name: 'factura 1.pdf',
      mimeType: 'application/pdf',
      size: pdf.length,
    });
    expect([...storage.files.keys()]).toHaveLength(1);
    expect([...storage.files.keys()][0]).not.toContain('factura');
  });

  it('downloads what was uploaded', async () => {
    const { service, intake } = await setup();
    await service.attach(intake.id, { name: 'f.pdf', bytes: pdf });
    const file = await service.download(intake.id);
    expect(file).toEqual({
      name: 'f.pdf',
      mimeType: 'application/pdf',
      bytes: pdf,
    });
  });

  it('replaces the previous file and does not leave the old one behind', async () => {
    const { service, storage, intake } = await setup();
    await service.attach(intake.id, { name: 'a.pdf', bytes: pdf });
    await service.attach(intake.id, { name: 'b.png', bytes: png });
    expect(storage.files.size).toBe(1);
    expect((await service.download(intake.id)).mimeType).toBe('image/png');
  });

  it.each([
    ['empty', Buffer.alloc(0), 'ATTACHMENT_EMPTY'],
    [
      'a disguised executable',
      Buffer.from('MZ fake.pdf'),
      'ATTACHMENT_TYPE_INVALID',
    ],
  ])('rejects %s and stores nothing', async (_n, bytes, code) => {
    const { service, storage, intake } = await setup();
    const error = await service
      .attach(intake.id, { name: 'x.pdf', bytes })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BusinessRuleViolation);
    expect(error).toMatchObject({ code });
    expect(storage.files.size).toBe(0);
  });

  it('rejects a file over the configured limit', async () => {
    const { service, intake } = await setup(10);
    await expect(
      service.attach(intake.id, { name: 'x.pdf', bytes: pdf }),
    ).rejects.toMatchObject({
      code: 'ATTACHMENT_TOO_LARGE',
    });
  });

  it('reports an unknown intake, and an intake without attachment, as not found', async () => {
    const { service, intake } = await setup();
    await expect(
      service.attach('nope', { name: 'x.pdf', bytes: pdf }),
    ).rejects.toBeInstanceOf(NotFound);
    await expect(service.download(intake.id)).rejects.toMatchObject({
      code: 'ATTACHMENT_NOT_FOUND',
    });
    await expect(service.download('nope')).rejects.toBeInstanceOf(NotFound);
  });

  it('removes the attachment and its file', async () => {
    const { service, storage, intake } = await setup();
    await service.attach(intake.id, { name: 'x.pdf', bytes: pdf });
    await service.remove(intake.id);
    expect(storage.files.size).toBe(0);
    await expect(service.download(intake.id)).rejects.toMatchObject({
      code: 'ATTACHMENT_NOT_FOUND',
    });
  });
});
