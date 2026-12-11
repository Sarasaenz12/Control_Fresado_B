import { UnpdfTextExtractor } from './unpdf-text-extractor.js';

/** PDF mínimo de una página con una línea de texto (el xref se reconstruye al leer). */
function tinyPdf(text: string) {
  const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n` +
      `3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n` +
      `4 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj\n` +
      `5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R/Size 6>>\n%%EOF\n`,
  );
}

describe('UnpdfTextExtractor', () => {
  const extractor = new UnpdfTextExtractor();

  it('reads the embedded text of a PDF', async () => {
    expect(
      await extractor.extract(tinyPdf('ORDEN DE TRABAJO N 00026')),
    ).toContain('ORDEN DE TRABAJO N 00026');
  });

  it('returns null for a damaged file instead of failing', async () => {
    expect(await extractor.extract(Buffer.from('%PDF-1.4 basura'))).toBeNull();
  });

  it('does not consume the buffer it was given', async () => {
    const bytes = tinyPdf('hola');
    await extractor.extract(bytes);
    expect(bytes.length).toBeGreaterThan(0);
    expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
  });
});
