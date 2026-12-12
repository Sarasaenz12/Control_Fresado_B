import { Injectable } from '@nestjs/common';
import writeXlsxFile from 'write-excel-file/node';
import { ExcelExporter } from '../application/ports.js';
import type { ExportSheet } from '../domain/export-sheets.js';

const MIN_WIDTH = 10;
const MAX_WIDTH = 50;

/** Ancho de cada columna según lo más largo que lleva (encabezado incluido), entre 10 y 50 caracteres. */
const widths = (sheet: ExportSheet) =>
  sheet.headers.map((header, column) => {
    const longest = Math.max(
      header.length,
      ...sheet.rows.map((row) => String(row[column] ?? '').length),
    );
    return { width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, longest + 2)) };
  });

/** Escribe el `.xlsx` con `write-excel-file`: encabezado en negrita y los números como números. */
@Injectable()
export class WriteExcelExporter extends ExcelExporter {
  async build(sheets: ExportSheet[]) {
    const buffer = await writeXlsxFile(
      sheets.map((sheet) => ({
        sheet: sheet.name,
        columns: widths(sheet),
        data: [
          sheet.headers.map((value) => ({
            value,
            fontWeight: 'bold' as const,
          })),
          ...sheet.rows.map((row) =>
            row.map((value) => (value === '' ? null : { value })),
          ),
        ],
      })) as never,
    ).toBuffer();
    return Buffer.from(buffer);
  }
}
