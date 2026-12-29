import type { ProductView } from '../../products/index.js';
import type { WorkAnswers } from '../../orders/index.js';
import { nextSteps, withCaseNote } from './next-steps.js';

const work = (
  questions: ProductView['questions'],
  answers: WorkAnswers | null = null,
) => ({ questions, answers });

describe('nextSteps', () => {
  it('says nothing when VANTIA already has everything', () => {
    expect(
      nextSteps({ works: [work('CROWN')], pendingCase: null, address: null }),
    ).toEqual([]);
  });

  it('says how the case that is still missing arrives', () => {
    const steps = (address: string | null) =>
      nextSteps({ works: [work('CROWN')], pendingCase: 'MODEL', address });
    expect(steps(null)).toEqual(['Lleva o envía el modelo físico a VANTIA.']);
    expect(steps('Calle 1 # 2-3')).toEqual([
      'Lleva o envía el modelo físico a VANTIA: Calle 1 # 2-3.',
    ]);
  });

  it('says once what each service needs from the client', () => {
    const steps = nextSteps({
      works: [
        work('ABUTMENT', { implantInfo: 'ANALOG' }),
        work('ABUTMENT', { implantInfo: 'ANALOG' }),
        work('MODEL_SCAN'),
        work('PATIENT_SCAN'),
        work('CROWN', { colorPending: 'CLIENT' }),
        work('TOOTH', { colorPending: 'VANTIA' }),
        work('GINGIVA', { waitsForDesign: true }),
      ],
      pendingCase: null,
      address: null,
    });
    expect(steps).toHaveLength(5);
    expect(steps[0]).toContain('sticker de cada implante');
    expect(steps[1]).toContain('modelos que vamos a escanear');
    expect(steps[2]).toContain('coordinar el escaneo');
    expect(steps[3]).toContain('confirma el color');
    expect(steps[4]).toContain('te envía el valor');
  });
});

describe('nextSteps of the services', () => {
  const steps = (...works: ReturnType<typeof work>[]) =>
    nextSteps({ works, pendingCase: null, address: 'Calle 1' });

  it('asks for the models only when the implant information is not digital', () => {
    expect(
      steps(
        work('ABUTMENT', { implantInfo: 'DIGITAL' }),
        work('IMPLANT_PARTS', { implantInfo: 'DIGITAL' }),
      ),
    ).toEqual([]);
    expect(steps(work('IMPLANT_PARTS', { implantInfo: 'ANALOG' }))).toEqual([
      'Para definir los aditamentos envía el montaje de los modelos articulados.',
    ]);
  });

  it('waits for the impression and schedules the appointments', () => {
    expect(
      steps(
        work('IMPRESSION_MODELS'),
        work('COLOR_SERVICE'),
        work('ASSISTANCE'),
      ),
    ).toEqual([
      'Haz llegar la impresión a VANTIA: Calle 1.',
      'VANTIA se comunica contigo para coordinar la cita de la toma de color.',
      'VANTIA se comunica contigo para coordinar la asistencia.',
    ]);
  });
});

describe('withCaseNote', () => {
  it('tells the laboratory how the case arrives, after what the client wrote', () => {
    expect(withCaseNote('Ajustar oclusión', 'MODEL')).toBe(
      'Ajustar oclusión\nCaso: envía el modelo físico.',
    );
    expect(withCaseNote(null, 'MODEL')).toBe('Caso: envía el modelo físico.');
    expect(withCaseNote(null, null)).toBeNull();
    expect(withCaseNote(null, null, 'MILLING')).toBe(
      'Los STL son para fresado.',
    );
    expect(withCaseNote(null, 'MODEL', 'DESIGN')).toBe(
      'Caso: envía el modelo físico.\nLos STL son para diseño.',
    );
  });
});
