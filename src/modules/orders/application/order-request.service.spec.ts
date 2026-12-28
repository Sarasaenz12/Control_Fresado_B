import { InMemoryFileStorage } from '../../../common/storage/testing/in-memory-file-storage.js';
import type { OrderRecord } from '../domain/order.js';
import { OrderRequestService } from './order-request.service.js';
import { InMemoryOrderRequests } from './testing/in-memory-order-requests.js';

const AT = new Date('2026-12-26T15:00:00.000Z');
const leidy = { userId: 'leidy', role: 'RECEPTION' };
const edgar = { userId: 'edgar', role: 'TECHNICIAN' };
const patient = { name: 'Paciente Demo', identification: '000' };
const details = {
  observations: 'Ajustar oclusión',
  paymentMethod: 'CASH' as const,
  patient: null,
  consent: false,
};
const scan = { name: 'Paciente Demo.stl', bytes: Buffer.from('solid demo') };

const setup = (cancelled = false) => {
  const order = {
    id: 'o1',
    number: 'D001',
    technicianId: 'edgar',
    cancellation: cancelled ? { at: AT, reason: 'Prueba' } : null,
  } as OrderRecord;
  const requests = new InMemoryOrderRequests();
  const storage = new InMemoryFileStorage();
  const service = new OrderRequestService(
    requests,
    { findById: (id) => Promise.resolve(id === 'o1' ? order : null) },
    storage,
    1024,
    () => AT,
  );
  return { service, requests, storage };
};

describe('OrderRequestService', () => {
  it('is empty until something is written', async () => {
    expect(await setup().service.get('o1')).toEqual({
      observations: null,
      paymentMethod: null,
      patient: null,
      consent: null,
    });
  });

  it('saves a patient only with the consent, and keeps who declared it', async () => {
    const { service } = setup();
    await expect(
      service.save('o1', { ...details, patient }, 'leidy'),
    ).rejects.toMatchObject({ code: 'PATIENT_CONSENT_REQUIRED' });
    const consent = { by: 'leidy', at: AT.toISOString() };
    expect(
      await service.save('o1', { ...details, patient, consent: true }, 'leidy'),
    ).toMatchObject({ patient, consent });
    // Cambiar otra cosa no obliga a declararlo otra vez ni borra quién lo hizo.
    expect(
      await service.save('o1', { ...details, patient }, 'camila'),
    ).toMatchObject({ consent });
    expect(await service.save('o1', details, 'camila')).toMatchObject({
      patient: null,
      consent: null,
    });
  });

  it('gives the technician only his orders, without anything that names the patient', async () => {
    const { service } = setup();
    await service.save('o1', { ...details, patient, consent: true }, 'leidy');
    const { id } = await service.addFile('o1', scan, 'leidy');
    const brief = await service.brief('o1', edgar);
    expect(brief.observations).toBe('Ajustar oclusión');
    expect(brief.files).toMatchObject([
      { position: 1, name: 'D001-archivo-1.stl' },
    ]);
    expect(JSON.stringify(brief)).not.toContain('Paciente');
    expect((await service.download('o1', id, edgar)).name).toBe(
      'D001-archivo-1.stl',
    );
    expect((await service.download('o1', id, leidy)).name).toBe(
      'Paciente Demo.stl',
    );
    const other = { ...edgar, userId: 'otro' };
    await expect(service.brief('o1', other)).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
    await expect(service.download('o1', id, other)).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
    });
  });

  it('really deletes a removed file, also in a cancelled order, and asks why', async () => {
    const { service, requests, storage } = setup(true);
    await storage.save('k', scan.bytes);
    const file = await requests.addFile({
      orderId: 'o1',
      key: 'k',
      name: scan.name,
      size: 10,
      uploadedById: 'leidy',
      at: AT,
    });
    await expect(service.removeFile('o1', file.id, ' ')).rejects.toMatchObject({
      code: 'ORDER_FILE_REASON_INVALID',
    });
    await service.removeFile('o1', file.id, 'Era de otro caso');
    expect(storage.files.size).toBe(0);
    await expect(service.download('o1', file.id, leidy)).rejects.toMatchObject({
      code: 'ORDER_FILE_NOT_FOUND',
    });
  });

  it('writes nothing new on a cancelled order', async () => {
    const { service } = setup(true);
    await expect(service.save('o1', details, 'leidy')).rejects.toMatchObject({
      code: 'ORDER_CANCELLED',
    });
    await expect(service.addFile('o1', scan, 'leidy')).rejects.toMatchObject({
      code: 'ORDER_CANCELLED',
    });
  });

  it('leaves no orphan file when it is rejected or cannot be saved', async () => {
    const { service, requests, storage } = setup();
    await expect(
      service.addFile('o1', { ...scan, name: 'x.exe' }, 'leidy'),
    ).rejects.toMatchObject({ code: 'ORDER_FILE_TYPE_INVALID' });
    requests.failOnAdd = true;
    await expect(service.addFile('o1', scan, 'leidy')).rejects.toThrow();
    expect(storage.files.size).toBe(0);
  });
});
