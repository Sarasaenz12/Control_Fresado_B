import { CATALOG_KINDS, normalizeCatalogName } from './catalog.js';

describe('normalizeCatalogName', () => {
  it('trims and collapses inner whitespace', () => {
    expect(normalizeCatalogName('BRAND', '  Aidite   Ultra  ').name).toBe(
      'Aidite Ultra',
    );
  });

  it('builds a key that ignores case, accents and spacing', () => {
    const a = normalizeCatalogName('BRAND', 'Ivoclar  Vivadent');
    const b = normalizeCatalogName('BRAND', ' ivoclar vivadent ');
    const c = normalizeCatalogName('MATERIAL', 'Zirconio');
    const d = normalizeCatalogName('MATERIAL', 'ZIRCÓNIO');
    expect(a.key).toBe(b.key);
    expect(c.key).toBe(d.key);
  });

  it('keeps the typed capitalization for names, but colors are always upper case', () => {
    expect(normalizeCatalogName('MATERIAL', 'PMMA').name).toBe('PMMA');
    expect(normalizeCatalogName('BRAND', 'Aidite').name).toBe('Aidite');
    expect(normalizeCatalogName('COLOR', ' a2 ').name).toBe('A2');
  });

  it('different words give different keys', () => {
    expect(normalizeCatalogName('BRAND', 'Aidite').key).not.toBe(
      normalizeCatalogName('BRAND', 'Amann').key,
    );
  });
});

describe('CATALOG_KINDS', () => {
  it('includes suppliers: they are a list with suggestions like the others', () => {
    expect(CATALOG_KINDS).toContain('SUPPLIER');
  });
});
