/** Puerto: saca el texto de un PDF. null si no se pudo leer o no trae texto (escaneado, dañado). */
export abstract class PdfTextExtractor {
  abstract extract(bytes: Buffer): Promise<string | null>;
}
