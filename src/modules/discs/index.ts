// API pública del módulo discs: otros módulos solo pueden importar desde aquí.
export { DiscsModule } from './discs.module.js';
export { DiscsLookup } from './application/discs-lookup.js';
export type {
  DiscExportInfo,
  DiscUseSummary,
  DiscSummary,
} from './application/discs-lookup.js';
export type { DiscSeries } from './domain/disc-number.js';
