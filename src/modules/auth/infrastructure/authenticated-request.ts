import type { Request } from 'express';
import type { AccessClaims } from '../application/token-service.js';

/** Petición con el usuario que dejó el guard de autenticación. */
export type AuthenticatedRequest = Request & { user?: AccessClaims };
