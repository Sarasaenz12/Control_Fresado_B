import type { RequestHandler } from 'express';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor.js';
import { requestId } from './common/middleware/request-id.middleware.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';
import {
  cookieOriginGuard,
  corsOptions,
  noStore,
  parseCorsOrigins,
} from './common/security/cors.js';
import type { Env } from './config/env.js';

/** La documentación interactiva (solo fuera de producción) necesita scripts propios: sin CSP estricta en /api/docs. */
const strictHeaders = helmet({
  contentSecurityPolicy: {
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
  },
});
const docsHeaders = helmet({ contentSecurityPolicy: false });
const securityHeaders: RequestHandler = (req, res, next) =>
  (req.path.startsWith('/api/docs') ? docsHeaders : strictHeaders)(
    req,
    res,
    next,
  );

/** Configuración común de la app: la usan `main.ts`, las pruebas e2e y el exportador de OpenAPI. */
export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  const origins = parseCorsOrigins(
    app.get<ConfigService<Env, true>>(ConfigService).get('CORS_ORIGIN'),
  );
  app.enableCors(corsOptions(origins));
  app.use(requestId);
  app.use(securityHeaders);
  app.use(noStore);
  app.use(cookieOriginGuard(origins));
  app.use(cookieParser()); // la cookie de refresco llega por aquí
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new RequestLoggingInterceptor());
}
