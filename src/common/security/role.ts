/**
 * Roles del sistema: Camila administra (ADMIN), Leidy recibe (RECEPTION), Edgar fresa (TECHNICIAN).
 * Viven en `common` porque tanto la autorización (auth) como la gestión de usuarios (users) los usan;
 * así los dos módulos no se importan entre sí.
 */
export const ROLES = ['ADMIN', 'RECEPTION', 'TECHNICIAN'] as const;
export type Role = (typeof ROLES)[number];
