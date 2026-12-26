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
│   ├── security/           PasswordHasher, roles, @Public()/@Roles()
│   └── errors/             excepciones de dominio base
└── modules/                un módulo por área de negocio
    ├── auth/               login, JWT, sesión, guards y @Public/@Roles (M1)
    ├── users/              Camila, Edgar, activación               (M1)
    ├── inventory/          referencias, proveedores, ingresos       (M2)
    ├── discs/              numeración, entrega, devolución, usos    (M3)
    ├── orders/             órdenes, procedimientos, autorización    (M4)
    ├── import/             Sheets, PDF, lectura documental          (M5)
    ├── verification/       fresados, discrepancias, reprocesos      (M6)
    ├── production/         tablero, estados, historial              (M7)
    ├── clients/            quién pide: fichas de doctores y técnicos-clientes
    ├── client-accounts/    cuenta de los clientes en el catálogo (aparte de auth)
    ├── products/           catálogo de productos y precios
    ├── order-tracking/     etapa de cada orden: pendiente, por revisar o cerrada
    ├── payments/           abonos, comprobantes y órdenes por cobrar (ver pagos.md)
    ├── billing/            factura no fiscal, ticket de precios y orden de trabajo (ver facturas.md)
    ├── audit/              bitácora transversal                     (M8)
    ├── reports/            consolidado, reportes, exportación       (M9)
    └── health/             /api/health
```

Cada módulo tiene la misma forma:

```
modules/<module>/
├── index.ts              API pública: lo único que otros módulos pueden importar
├── <module>.module.ts    módulo de Nest
├── <module>.controller.ts  (HTTP, delgado)
├── dto/                  entradas y salidas (esquemas zod)
├── application/          casos de uso (orquestan, abren transacciones)
├── domain/               reglas de negocio PURAS (sin Nest ni Prisma), muy probadas
└── infrastructure/       repositorios Prisma, clientes externos
```

Los números de los hitos (M1…M9) son los de los issues del repositorio.

## Reglas (las comprueba `npm run arquitectura` y el CI)

1. **Un módulo solo importa de otro por su `index.ts`.** Nada de `../inventory/infrastructure/...`.
2. **`domain/` es puro:** sin `@nestjs`, sin Prisma, sin importar `application`, `infrastructure`, `dto` ni `common`. Es donde viven numeración, discrepancias, estados y prioridad, y se prueba sin base de datos.
3. **`common/` no conoce a los módulos.**
4. **Sin dependencias circulares.** Si dos módulos se necesitan mutuamente, uno publica un evento o se extrae una interfaz.
5. **Cada módulo es dueño de sus tablas.** Otro módulo no consulta sus tablas con Prisma: pide el dato por la API pública del dueño.
6. **La auditoría es transversal:** los demás módulos la usan por la API pública de `audit`.

## Dependencias permitidas entre módulos

```
auth → users
discs → inventory, audit
orders → clients, users, audit
clients → audit
client-accounts → clients
products → audit
import → orders
verification → orders, discs, audit
production → orders, discs, audit
reports → inventory, discs, orders, verification, production
order-tracking → orders, production, verification
payments → orders
billing → orders, clients
```

Los casos de uso que cruzan módulos (p. ej. entregar un disco) viven en el módulo que los inicia y llaman a los demás por su API pública.

## Convención de respuestas de la API

Las respuestas llevan **solo lo que el cliente necesita**:

- **Error:** `{ status, code, message, details? }`. El id de la petición va en la cabecera `x-request-id` (y en los logs), no en el cuerpo; la ruta y la hora no se repiten.
- **Usuario:** `{ id, email, name, role, active }`. Nunca el hash ni campos internos.
- Cada recurso nuevo se serializa con una función explícita (`toUserView`…), no devolviendo la fila de la base tal cual: así una columna nueva no se filtra sola.
