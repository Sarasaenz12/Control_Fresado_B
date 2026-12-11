import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { RequestLoggingInterceptor } from './common/interceptors/request-logging.interceptor.js';
import { requestId } from './common/middleware/request-id.middleware.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';

/** Configuración común de la app: la usan `main.ts`, las pruebas e2e y el exportador de OpenAPI. */
export function configureApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  app.use(requestId);
  app.use(cookieParser()); // la cookie de refresco llega por aquí
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new RequestLoggingInterceptor());
}
