import { cleanAnswers, describeAnswers } from './work-answers.js';

describe('cleanAnswers', () => {
  it('drops what was not answered, and is null when nothing was', () => {
    expect(cleanAnswers({ notes: '  ', implantTeeth: [] }, null)).toBeNull();
    expect(cleanAnswers({ waitsForDesign: false }, null)).toBeNull();
    expect(cleanAnswers({ secondAnodizing: 'Oro' }, null)).toBeNull();
    expect(cleanAnswers(null, null)).toBeNull();
    expect(cleanAnswers(undefined, null)).toBeNull();
    expect(
      cleanAnswers({ mounting: 'TOOTH', notes: ' Con  cuidado ' }, null),
    ).toEqual({ mounting: 'TOOTH', notes: 'Con cuidado' });
  });

  it('keeps the implant teeth only when it goes on both, sorted and once', () => {
    const implantTeeth = [21, 11, 21];
    expect(cleanAnswers({ mounting: 'BOTH', implantTeeth }, null)).toEqual({
      mounting: 'BOTH',
      implantTeeth: [11, 21],
    });
    expect(cleanAnswers({ mounting: 'IMPLANT', implantTeeth }, null)).toEqual({
      mounting: 'IMPLANT',
    });
  });

  it('with a color there is nothing left to confirm', () => {
    expect(cleanAnswers({ colorPending: 'VANTIA' }, 'VITA A2')).toBeNull();
    expect(cleanAnswers({ colorPending: 'VANTIA' }, null)).toEqual({
      colorPending: 'VANTIA',
    });
  });
});

describe('describeAnswers', () => {
  it('says everything in one line', () => {
    expect(
      describeAnswers({
        mounting: 'BOTH',
        implantTeeth: [12],
        colorPending: 'VANTIA',
        anodizing: '17 · Cian',
        waitsForDesign: true,
        preferredDate: '2027-01-15T09:00',
        notes: 'Con cuidado',
      }),
    ).toBe(
      'Sobre implante: 12, los demás sobre diente · Color por confirmar: VANTIA hace la toma · Anodizado: 17 · Cian · Esperar el diseño · Día que le interesa: 15/01/2027, 09:00 · Con cuidado',
    );
  });

  it('says only what is known', () => {
    expect(describeAnswers(null)).toBeNull();
    expect(describeAnswers({ mounting: 'IMPLANT' })).toBe('Sobre implante');
    expect(describeAnswers({ mounting: 'BOTH' })).toBe(
      'Sobre diente y sobre implante',
    );
    expect(describeAnswers({ colorPending: 'CLIENT' })).toBe(
      'Color por confirmar',
    );
  });
});

describe('implant services', () => {
  it('reads both colors, how the implant information arrives and the scan body', () => {
    const answers = cleanAnswers(
      {
        anodizing: ' 17 · Cian ',
        secondAnodizing: '3 · Oro',
        implantInfo: 'ANALOG',
        scanBody: ' ABC-1 ',
      },
      null,
    );
    expect(describeAnswers(answers)).toBe(
      'Anodizado: 17 · Cian y 3 · Oro · Información del implante: análoga · Scan body: ABC-1',
    );
    expect(describeAnswers({ implantInfo: 'DIGITAL' })).toBe(
      'Información del implante: digital',
    );
  });
});
