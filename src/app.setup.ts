import type { INestApplication } from '@nestjs/common';
import { TodasLasExcepcionesFilter } from './common/filters/todas-las-excepciones.filter.js';
import { RegistroPeticionesInterceptor } from './common/interceptors/registro-peticiones.interceptor.js';
import { idPeticion } from './common/middleware/id-peticion.middleware.js';
import { crearPipeDeValidacion } from './common/pipes/validacion.pipe.js';

/** Configuración común de la app: la usan `main.ts`, las pruebas e2e y el exportador de OpenAPI. */
export function configurarApp(app: INestApplication) {
  app.setGlobalPrefix('api');
  app.use(idPeticion);
  app.useGlobalPipes(crearPipeDeValidacion());
  app.useGlobalFilters(new TodasLasExcepcionesFilter());
  app.useGlobalInterceptors(new RegistroPeticionesInterceptor());
}
