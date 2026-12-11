import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Env } from './config/env.js';
import { mountDocs } from './openapi.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  configureApp(app);
  if (config.get('NODE_ENV') !== 'production') mountDocs(app);
  app.enableCors({ origin: config.get('CORS_ORIGIN').split(',') });
  app.enableShutdownHooks();
  await app.listen(config.get('PORT'));
}
await bootstrap();
