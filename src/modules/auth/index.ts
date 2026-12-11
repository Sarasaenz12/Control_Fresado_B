// API pública del módulo auth: otros módulos solo pueden importar desde aquí.
export { AuthModule } from './auth.module.js';
export { TokenService } from './application/token-service.js';
export type { AccessClaims } from './application/token-service.js';
