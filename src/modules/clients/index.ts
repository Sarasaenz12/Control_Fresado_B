// API pública del módulo clients: otros módulos solo pueden importar desde aquí.
export { ClientsModule } from './clients.module.js';
export {
  ClientsLookup,
  type ClientSummary,
} from './application/clients-lookup.js';
export { ClientsRegistry } from './application/clients-registry.js';
export { validClient } from './application/valid-client.js';
export {
  CLIENT_TYPES,
  type ClientData,
  type ClientRecord,
  type ClientType,
} from './domain/client.js';
