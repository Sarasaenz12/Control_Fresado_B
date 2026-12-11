// Genera docs/openapi.json sin abrir la base de datos ni escuchar en un puerto.
// Uso: npm run openapi
import { mkdirSync, writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { configurarApp } from '../app.setup.js';
import { crearDocumentoOpenApi } from '../openapi.js';

const app = await NestFactory.create(AppModule, { logger: false });
configurarApp(app);
const documento = crearDocumentoOpenApi(app);
mkdirSync('docs', { recursive: true });
writeFileSync('docs/openapi.json', JSON.stringify(documento, null, 2) + '\n');
await app.close();
console.log('docs/openapi.json actualizado');
