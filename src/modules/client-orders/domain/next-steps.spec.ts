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
    const steps = (
      pendingCase: 'MODEL' | 'SCANS',
      address: string | null = null,
    ) => nextSteps({ works: [work('CROWN')], pendingCase, address });
    expect(steps('MODEL')).toEqual([
      'Lleva o envía el modelo físico a VANTIA.',
    ]);
    expect(steps('MODEL', 'Calle 1 # 2-3')).toEqual([
      'Lleva o envía el modelo físico a VANTIA: Calle 1 # 2-3.',
    ]);
    expect(steps('SCANS')[0]).toContain('«Mis pedidos»');
  });

  it('says once what each service needs from the client', () => {
    const steps = nextSteps({
      works: [
        work('ABUTMENT'),
        work('ABUTMENT'),
        work('MODEL_SCAN'),
        work('PATIENT_SCAN'),
        work('CROWN', { colorPending: 'CLIENT' }),
        work('TOOTH', { colorPending: 'VANTIA' }),
      ],
      pendingCase: null,
      address: null,
    });
    expect(steps).toHaveLength(4);
    expect(steps[0]).toContain('información de los implantes');
    expect(steps[1]).toContain('modelos que vamos a escanear');
    expect(steps[2]).toContain('coordinar el escaneo');
    expect(steps[3]).toContain('confirma el color');
  });
});

describe('withCaseNote', () => {
  it('tells the laboratory how the case arrives, after what the client wrote', () => {
    expect(withCaseNote('Ajustar oclusión', 'MODEL')).toBe(
      'Ajustar oclusión\nCaso: envía el modelo físico.',
    );
    expect(withCaseNote(null, 'SCANS')).toBe(
      'Caso: envía los archivos STL después.',
    );
    expect(withCaseNote(null, null)).toBeNull();
  });
});
