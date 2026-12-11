// API pública del módulo inventory: otros módulos solo pueden importar desde aquí.
export { InventoryModule } from './inventory.module.js';
// Medida corta de una referencia (`98×18 A2`): la usan otros módulos para mostrar discos.
export { formatSize } from './domain/size.js';
