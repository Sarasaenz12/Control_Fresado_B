import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.js';
import { mountDocs } from './openapi.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // Detrás de un proxy de confianza, la IP real (para el límite de peticiones) viene en X-Forwarded-For.
  if (config.get('TRUST_PROXY')) app.set('trust proxy', 1);
  configureApp(app);
  if (config.get('NODE_ENV') !== 'production') mountDocs(app);
  app.enableCors({ origin: config.get('CORS_ORIGIN').split(',') });
  app.enableShutdownHooks();
  await app.listen(config.get('PORT'));
}
await bootstrap();
