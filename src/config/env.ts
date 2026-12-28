import { z } from 'zod';
import { parseCorsOrigins } from '../common/security/cors.js';

const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  // Orígenes del frontend separados por coma (esquema://host[:puerto]); sin comodines ni rutas.
  CORS_ORIGIN: z
    .string()
    .default('http://localhost:5173')
    .superRefine((value, ctx) => {
      try {
        parseCorsOrigins(value);
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          message:
            error instanceof Error ? error.message : 'CORS_ORIGIN inválida',
        });
      }
    }),
  // Secretos distintos para el token de acceso y el de refresco; sin valor por defecto a propósito.
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET necesita al menos 32 caracteres'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32, 'JWT_REFRESH_SECRET necesita al menos 32 caracteres'),
  // Carpeta de los adjuntos (fuera del repo) y tamaño máximo por archivo.
  UPLOADS_DIR: z.string().min(1).default('./uploads'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(5_242_880), // 5 MB
  MAX_ORDER_FILE_BYTES: z.coerce.number().int().positive().default(104_857_600), // 100 MB por escaneo o foto
  MAX_IMPORT_BYTES: z.coerce.number().int().positive().default(10_485_760), // 10 MB por Excel
  // Zona horaria del laboratorio (IANA): define el «día» de recepción de una orden y su fecha comprometida.
  LAB_TIMEZONE: z
    .string()
    .default('America/Bogota')
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat('en-CA', { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }, 'LAB_TIMEZONE debe ser una zona horaria IANA válida (p. ej. America/Bogota)'),
  // Sincronización de órdenes desde Google Sheets. Las credenciales SOLO por entorno (nunca en el repo).
  ORDERS_SYNC_FROM: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'ORDERS_SYNC_FROM debe ser AAAA-MM-DD')
    .optional(),
  ORDERS_SHEET_TAB: z.string().min(1).default('Órdenes'),
  GOOGLE_SHEET_ID: z.string().min(1).optional(),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().min(1).optional(),
  GOOGLE_PRIVATE_KEY: z.string().min(1).optional(),
  // Salida de los fresados verificados a la hoja «Control de discos». Usa las mismas credenciales de Google, pero la
  // cuenta de servicio necesita permiso de EDICIÓN en esa hoja. Sin FORM_LOG_FROM y FORM_LOG_SHEET_ID no se escribe nada.
  FORM_LOG_SHEET_ID: z.string().min(1).optional(),
  FORM_LOG_TAB: z.string().min(1).default('Respuestas de formulario 1'),
  FORM_LOG_FROM: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'FORM_LOG_FROM debe ser AAAA-MM-DD')
    .optional(),
  /** Cada cuántos segundos se envía lo pendiente en segundo plano; 0 = solo a mano. */
  FORM_LOG_INTERVAL_SECONDS: z.coerce.number().int().min(0).default(60),
  // Límites de peticiones por IP y por minuto: general y estricto para /auth/login y /auth/refresh.
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  // «true» solo detrás de un proxy o balanceador de confianza: toma la IP real de X-Forwarded-For.
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900), // 15 min
  REFRESH_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(604_800), // 7 días
  // La de los clientes dura más: usan el catálogo instalado en su celular y se renueva cada vez que entran.
  CLIENT_SESSION_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(7_776_000), // 90 días
  /** Dirección del catálogo de pedidos: a ella llevan los enlaces de los correos. */
  PORTAL_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:5176'),
  /** Dirección pública de este servidor: de ella toman los correos el código QR. */
  API_URL: z.url({ protocol: /^https?$/ }).default('http://localhost:3000'),
  /** Fuera de producción los correos no se envían: quedan como páginas en esta carpeta. */
  MAIL_OUTBOX_DIR: z.string().min(1).default('./outbox'),
});

export type Env = z.infer<typeof schema>;

/** Valida las variables de entorno al arrancar; falla con un mensaje claro si falta alguna. */
export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = schema.safeParse(config);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Configuración inválida: ${details}`);
  }
  return parsed.data;
}
