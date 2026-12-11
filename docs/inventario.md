# Inventario: catálogos y referencias

Módulo `inventory` (M2). Hoy: catálogos de atributos (#69), referencias (#11) y proveedores (#12). Siguen ingresos (#13) y existencias (#14).

## Catálogos de atributos (configuración)

Listas administrables que alimentan las referencias de disco. Solo `ADMIN`.

| Segmento (`:kind`) | Qué es |
|---|---|
| `materials` | Material (Zirconio, PMMA…) |
| `brands` | Marca |
| `disc-types` | Tipo de disco |
| `colors` | Color (A1, A2, B1…) |
| `suppliers` | Proveedor de los ingresos |

| Endpoint | Qué hace |
|---|---|
| `GET /api/inventory/catalogs/:kind?q=&includeInactive=` | Lista (activos por defecto, por nombre). `q` sirve para sugerencias al escribir |
| `POST /api/inventory/catalogs/:kind` | `{ name }` agrega un elemento |
| `PATCH /api/inventory/catalogs/:kind/:id` | `{ name?, active? }` renombra o activa/desactiva |

Respuesta de cada elemento: `{ id, name, active }`.

Reglas:

- **Único por lista** sin distinguir mayúsculas, tildes ni espacios sobrantes (`Zirconio` = `ZIRCÓNIO`): `409 CATALOG_ITEM_EXISTS`. La misma palabra puede estar en listas distintas.
- Los **colores** se guardan siempre en mayúscula.
- **No se elimina, se desactiva:** las referencias existentes siguen usando el elemento; un elemento inactivo deja de ofrecerse.
- **Proveedores** son la misma lista con sugerencias: `GET /api/inventory/catalogs/suppliers?q=den` devuelve los que coinciden mientras se escribe. El servicio `findOrCreate` (lo usará el ingreso, #13) devuelve el proveedor existente o lo crea si es nuevo, sin duplicar por mayúsculas, tildes ni espacios; si el existente está desactivado responde `422 CATALOG_ITEM_INACTIVE` en vez de reutilizarlo en silencio.
- **Diámetro y altura no son catálogo:** son números que se validan en la referencia (#11).

## Referencias de disco

Una **referencia** = material + marca + tipo + diámetro + altura + color. El inventario se agrupa por ella. Solo `ADMIN`.

| Endpoint | Qué hace |
|---|---|
| `GET /api/inventory/references?materialId=&brandId=&discTypeId=&colorId=&includeInactive=` | Lista (activas por defecto) |
| `GET /api/inventory/references/:id` | Consulta una |
| `POST /api/inventory/references` | `{ materialId, brandId, discTypeId, colorId, diameter, height, minStock?, code? }` |
| `PATCH /api/inventory/references/:id` | `{ minStock?, code?, active? }` |

Respuesta (solo lo necesario): `{ id, name, material, brand, discType, minStock, code, active }`, donde `name` es la medida corta `98×18 A2`.

Reglas:

- **Combinación única** (`409 REFERENCE_EXISTS`). Cambiar solo el color ya es otra referencia.
- Material, marca, tipo y color deben existir, estar **activos** y ser del catálogo correcto (`422 CATALOG_ITEM_INVALID`). Se envían los `id` que da `/inventory/catalogs/:kind`.
- Diámetro (1–300) y altura (1–100) son enteros en milímetros.
- **La identidad no se edita:** cambiarla alteraría los discos que ya usan la referencia. Solo se editan `minStock`, `code` y `active`.
- **No hay DELETE:** se desactiva. Así nunca se pierde una referencia que ya tiene discos.
- `minStock` es opcional (`null` = sin mínimo). El aviso de stock bajo vive solo en la app (#14).
- Normalización de medidas: `formatSize` y `parseSize` (`domain/size.ts`) entienden `98X18A2`, `98x18 a2` y `98×18 A2`. `parseSize` lo usará la importación de Excel (#16); lo que no se entiende devuelve `null`, no se inventa.
