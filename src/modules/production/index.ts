// API pública del módulo production: otros módulos solo pueden importar desde aquí.
export { ProductionModule } from './production.module.js';
export type { ProductionState } from './domain/production.js';
export {
  ProductionLookup,
  type WorkProgress,
} from './application/production-lookup.js';
