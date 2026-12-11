# Inventario: catálogos y referencias

Módulo `inventory` (M2). Hoy: catálogos de atributos (issue #69). Siguen referencias (#11), proveedores (#12), ingresos (#13) y existencias (#14).

## Catálogos de atributos (configuración)

Listas administrables que alimentan las referencias de disco. Solo `ADMIN`.

| Segmento (`:kind`) | Qué es |
|---|---|
| `materials` | Material (Zirconio, PMMA…) |
| `brands` | Marca |
| `disc-types` | Tipo de disco |
| `colors` | Color (A1, A2, B1…) |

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
- **Diámetro y altura no son catálogo:** son números que se validan en la referencia (#11).
