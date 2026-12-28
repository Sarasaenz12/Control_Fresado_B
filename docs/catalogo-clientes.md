# Catálogo de los clientes

Módulo `catalog` (paso 10 del portal de pedidos). Los productos como los ve un cliente. No guarda nada: Camila los administra en `products` ([productos.md](productos.md)) y aquí solo se decide qué ve cada quien.

| Endpoint | Quién | Qué trae |
|---|---|---|
| `GET /api/portal/products` | Cualquiera | Los productos **sin precio** (ni la marca de «A cotizar») |
| `GET /api/portal/me/products` | Cliente con sesión | Los de su lista, con `price` y `quoteOnly` |
| `GET /api/portal/products/:id/photo` | Cualquiera | La foto. Se puede guardar 5 minutos |

Cada producto: `id`, `category`, `material`, `aestheticLevel`, `hasPhoto`, `name`, `description`, `note`, `facts`.

- **La lista de precios la decide la cuenta**, no la petición: un técnico no puede pedir los precios de doctor. Una sesión de trabajador no sirve aquí.
- **Quien no ha entrado** ve los textos de doctor y, si el producto no los tiene, los de técnico. No los de la versión pública: les habla a los pacientes y va en su propio catálogo.
- **Lo apagado no se ve**, tampoco su foto.
