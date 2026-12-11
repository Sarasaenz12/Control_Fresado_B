import { Injectable } from '@nestjs/common';
import readXlsxFile from 'read-excel-file/node';
import { SpreadsheetReader } from '../application/spreadsheet-reader.js';

/** Lee un .xlsx con `read-excel-file`: devuelve las celdas de todas las hojas. */
@Injectable()
export class ExcelSpreadsheetReader extends SpreadsheetReader {
  async read(bytes: Buffer) {
    const sheets = await readXlsxFile(bytes);
    return sheets.map((s) => s.data);
  }
}
