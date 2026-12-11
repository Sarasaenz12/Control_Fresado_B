# Inventario: catálogos y referencias

Módulo `inventory` (M2). Hoy: catálogos de atributos (#69), referencias (#11), proveedores (#12), ingresos (#13) y existencias (#14).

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

## Ingresos

Un **ingreso** es una compra de discos de una o varias referencias, con proveedor, número de factura y fecha. Sin ubicaciones ni precios. Solo `ADMIN`.

| Endpoint | Qué hace |
|---|---|
| `POST /api/inventory/intakes` | `{ supplier, invoiceNumber, date, items: [{ referenceId, quantity }] }` |
| `GET /api/inventory/intakes` | Lista, el más reciente primero: `{ id, supplier, invoiceNumber, date, total }` |
| `GET /api/inventory/intakes/:id` | Detalle con líneas: `items: [{ referenceId, name, quantity }]` |

Reglas:

- **El stock son los discos:** el ingreso crea **un disco `AVAILABLE` por cada unidad**, todo en **una transacción** (ingreso + líneas + discos). Si algo falla no queda nada a medias. No hay contador que se pueda pisar: dos ingresos simultáneos suman sus discos sin perder ninguno.
- **Cada disco guarda su ingreso de origen** (`Disc.intakeId`) y su referencia. El número visible `#NNN` y los cambios de estado llegan con M3 (`discs`), que usará esta tabla.
- **Factura única por proveedor:** `409 INVOICE_EXISTS`. El número se guarda normalizado (sin espacios sobrantes, en mayúscula): ` fe-100 `, `fe-100` y `FE-100` son el mismo número (pero `FE-100` y `FE 100` no: no se adivina). Lo garantiza la base de datos, también con dos peticiones simultáneas.
- **Proveedor por nombre:** si es nuevo se agrega al catálogo; si ya existe (aunque se escriba distinto) se reutiliza. Un proveedor desactivado no se reutiliza en silencio (`422 CATALOG_ITEM_INACTIVE`). Un ingreso rechazado no crea el proveedor.
- **Cantidades:** enteros de 1 a 1000 por línea (`400` si no; el dominio también rechaza ≤ 0). Una sola línea por referencia (`422 DUPLICATE_REFERENCE`).
- Las referencias deben existir y estar activas (`422 REFERENCE_INVALID`).
- **No se editan ni se borran.** Corregir un ingreso se hará con reversión y rastro (M8). El adjunto de la factura es opcional y llega con #15.

## Existencias

`GET /api/inventory/stock` (solo `ADMIN`, solo lectura): una fila por referencia activa con sus discos contados por estado.

```json
{ "referenceId": "…", "name": "98×18 A2", "material": "Zirconio", "brand": "Aidite", "discType": "Multicapa",
  "available": 2, "inUse": 1, "retired": 4, "minStock": 3, "lowStock": true }
```

- **Se cuenta en una sola consulta agrupada** sobre `Disc` (referencia + estado); los discos `DELETED` no cuentan. Una referencia sin discos aparece en ceros.
- **`lowStock`** = hay stock mínimo definido **y** `available < minStock` (regla pura en `domain/stock.ts`). Sin mínimo nunca avisa. El aviso vive solo en la app: no hay notificaciones externas en V1.
- **Filtros:** `materialId`, `colorId`, `diameter`, `height` (tamaño) y `onlyLow=true` para ver solo las que están bajas.
- Ruta en inglés y bajo `inventory`, como el resto (el issue decía `/api/inventario/existencias`).
