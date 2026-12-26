import type { LabProfile } from '../domain/lab-profile.js';
import type { OrderPaper } from './order-paper.js';

export interface PaperHeader extends LabProfile {
  logo: Buffer | null;
}

/** Dibuja los papeles en PDF. */
export abstract class PaperRenderer {
  /** Hoja carta para el cliente: trabajos, precios y total. */
  abstract invoice(
    paper: OrderPaper,
    header: PaperHeader,
    issue: { version: number; issuedOn: string },
  ): Promise<Buffer>;
  /** 80 mm para el laboratorio: trabajos, precios y total. */
  abstract priceTicket(paper: OrderPaper, header: PaperHeader): Promise<Buffer>;
  /** 80 mm para el técnico: sin precios ni nombre del cliente, solo su código. */
  abstract workOrder(paper: OrderPaper, header: PaperHeader): Promise<Buffer>;
  /** Una imagen dañada no se guarda: rompería todos los papeles siguientes. */
  abstract canDraw(image: Buffer): boolean;
}
