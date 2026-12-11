import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { configurarApp } from './app.setup.js';
import type { Env } from './config/env.js';
import { montarDocumentacion } from './openapi.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  configurarApp(app);
  if (config.get('NODE_ENV') !== 'production') montarDocumentacion(app);
  app.enableCors({ origin: config.get('CORS_ORIGIN').split(',') });
  app.enableShutdownHooks();
  await app.listen(config.get('PORT'));
}
await bootstrap();
