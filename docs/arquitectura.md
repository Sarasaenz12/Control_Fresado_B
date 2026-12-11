# Arquitectura: monolito modular

Un solo proceso y una sola base de datos, pero el código se divide en **módulos de negocio** con fronteras claras. Si algún día un módulo debe salir a su propio servicio, ya está aislado.

## Carpetas

```
src/
├── main.ts                 arranque (prefijo /api, CORS, cierre limpio)
├── app.module.ts           raíz: importa los módulos
├── config/                 variables de entorno validadas (zod)
├── prisma/                 PrismaService (acceso a PostgreSQL), global
├── common/                 transversal, sin conocer el negocio
│   ├── filters/            filtro global de errores
│   ├── pipes/              validación
│   ├── guards/             autenticación y roles
│   ├── decorators/         @Roles(), @UsuarioActual()
│   └── errors/             excepciones de dominio base
└── modules/                un módulo por área de negocio
    ├── auth/               login, JWT, sesión                      (M1)
    ├── usuarios/           Camila, Edgar, activación               (M1)
    ├── inventario/         referencias, proveedores, ingresos       (M2)
    ├── discos/             numeración, entrega, devolución, usos    (M3)
    ├── ordenes/            órdenes, procedimientos, autorización    (M4)
    ├── importacion/        Sheets, PDF, lectura documental          (M5)
    ├── verificacion/       fresados, discrepancias, reprocesos      (M6)
    ├── produccion/         tablero, estados, historial              (M7)
    ├── auditoria/          bitácora transversal                     (M8)
    ├── reportes/           consolidado, reportes, exportación       (M9)
    └── health/             /api/health
```

Cada módulo tiene la misma forma:

```
modules/<modulo>/
├── index.ts              API pública: lo único que otros módulos pueden importar
├── <modulo>.module.ts    módulo de Nest
├── <modulo>.controller.ts  (HTTP, delgado)
├── dto/                  entradas y salidas (esquemas zod)
├── application/          casos de uso (orquestan, abren transacciones)
├── domain/               reglas de negocio PURAS (sin Nest ni Prisma), muy probadas
└── infrastructure/       repositorios Prisma, clientes externos
```

Los números de los hitos (M1…M9) son los de los issues del repositorio.

## Reglas (las comprueba `npm run arquitectura` y el CI)

1. **Un módulo solo importa de otro por su `index.ts`.** Nada de `../inventario/infrastructure/...`.
2. **`domain/` es puro:** sin `@nestjs`, sin Prisma, sin importar `application`, `infrastructure`, `dto` ni `common`. Es donde viven numeración, discrepancias, estados y prioridad, y se prueba sin base de datos.
3. **`common/` no conoce a los módulos.**
4. **Sin dependencias circulares.** Si dos módulos se necesitan mutuamente, uno publica un evento o se extrae una interfaz.
5. **Cada módulo es dueño de sus tablas.** Otro módulo no consulta sus tablas con Prisma: pide el dato por la API pública del dueño.
6. **La auditoría es transversal:** los demás módulos la usan por la API pública de `auditoria`.

## Dependencias permitidas entre módulos

```
auth → usuarios
discos → inventario, auditoria
ordenes → auditoria
importacion → ordenes
verificacion → ordenes, discos, auditoria
produccion → ordenes, discos, auditoria
reportes → inventario, discos, ordenes, verificacion, produccion
```

Los casos de uso que cruzan módulos (p. ej. entregar un disco) viven en el módulo que los inicia y llaman a los demás por su API pública.
