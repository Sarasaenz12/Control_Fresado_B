import { Injectable } from '@nestjs/common';
import { DiscsLookup } from '../../discs/index.js';
import { DiscDirectory } from '../application/directories.js';

/** Adaptador: consulta discos por la API pública del módulo discs (no toca sus tablas). */
@Injectable()
export class DiscsDirectory extends DiscDirectory {
  constructor(private readonly discs: DiscsLookup) {
    super();
  }

  async find(id: string) {
    const disc = await this.discs.findSummary(id);
    return disc
      ? { id: disc.id, series: disc.series, everDelivered: disc.everDelivered }
      : null;
  }
}
