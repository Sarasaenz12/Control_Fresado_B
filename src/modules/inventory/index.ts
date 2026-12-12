// API pública del módulo inventory: otros módulos solo pueden importar desde aquí.
export { InventoryModule } from './inventory.module.js';
// Medida corta de una referencia (`98×18 A2`): la usan otros módulos para mostrar discos.
export { InventoryLookup } from './application/inventory-lookup.js';
export type {
  IntakeSummary,
  ReferenceInfo,
} from './application/inventory-lookup.js';
export { formatSize } from './domain/size.js';
