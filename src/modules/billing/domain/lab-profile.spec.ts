import { DEFAULT_LAB_PROFILE, normalizeLabProfile } from './lab-profile.js';

describe('normalizeLabProfile', () => {
  it('trims the texts and leaves the empty ones as unknown', () => {
    expect(
      normalizeLabProfile({
        name: ' VANTIA  Lab ',
        phone: ' 300 000  0000 ',
        email: '',
        address: '   ',
        footerNote: null,
        transferKey: ' @llave  demo ',
      }),
    ).toEqual({
      name: 'VANTIA Lab',
      phone: '300 000 0000',
      email: null,
      address: null,
      footerNote: null,
      transferKey: '@llave demo',
    });
  });

  it('never leaves the paper without a name', () => {
    expect(
      normalizeLabProfile({ ...DEFAULT_LAB_PROFILE, name: '  ' }).name,
    ).toBe('VANTIA');
  });
});
