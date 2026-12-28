# Catálogo de los clientes

Módulo `catalog` (paso 10 del portal de pedidos). Los productos como los ve un cliente. No guarda nada: Camila los administra en `products` ([productos.md](productos.md)) y aquí solo se decide qué ve cada quien.

| Endpoint | Quién | Qué trae |
|---|---|---|
| `GET /api/portal/products` | Cualquiera | Los productos para pacientes, **sin precio** (ni la marca de «A cotizar») |
| `GET /api/portal/me/products` | Cliente con sesión | Los de su lista, con `price` y `quoteOnly` |
| `GET /api/portal/products/:id/photo` | Cualquiera | La foto. Se puede guardar 5 minutos |

Cada producto: `id`, `category`, `questions` (qué se le pregunta al pedirlo, [productos.md](productos.md)), `material`, `aestheticLevel`, `hasPhoto`, `name`, `summary` (la frase de la tarjeta), `description`, `note`, `facts`.

- **La lista de precios la decide la cuenta**, no la petición: un técnico no puede pedir los precios de doctor. Una sesión de trabajador no sirve aquí.
- **Quien no ha entrado** ve la versión pública, la que les habla a los pacientes (Sara, 28-dic-2026). Es la misma que un doctor les muestra a los suyos. Un producto sin versión pública no sale ahí.
- **El orden** es el de los catálogos de VANTIA: carillas, coronas, incrustaciones, provisionales y servicios; dentro de cada una, por `position`.
- **Lo apagado no se ve**, tampoco su foto.
