import { extractText, getDocumentProxy } from 'unpdf';
import { PdfTextExtractor } from '../application/pdf-text-extractor.js';

/** Lee el texto incrustado del PDF con `unpdf`. No hace OCR: un PDF escaneado devuelve null. */
export class UnpdfTextExtractor extends PdfTextExtractor {
  async extract(bytes: Buffer) {
    try {
      // Se copia: pdf.js se queda con el buffer que recibe y el original se sigue usando.
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const { text } = await extractText(pdf, { mergePages: true });
      return text.trim() || null;
    } catch {
      return null; // un PDF dañado no es un error del servidor: queda para revisión
    }
  }
}
