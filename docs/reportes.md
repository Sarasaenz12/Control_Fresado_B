# Reportes

Solo `ADMIN` (Camila). Todos leen de los demás módulos por su API pública y no tienen tablas propias.

## Consolidado de piezas fresadas (RF-033)

`GET /api/reports/consolidated?from=AAAA-MM-DD&to=AAAA-MM-DD` — días del laboratorio (zona `LAB_TIMEZONE`), ambos
incluidos, hasta 366 días.

Devuelve **un solo conteo** con varias agrupaciones, así que todas suman el mismo `total`:

```json
{ "from": "2026-12-01", "to": "2026-12-31", "total": 9,
  "byDay":      [{ "key": "2026-12-01", "pieces": 0 }, …],
  "byMonth":    [{ "key": "2026-12", "pieces": 9 }],
  "byArea":     [{ "key": "LAB", "pieces": 7 }, { "key": "CLINIC", "pieces": 2 }],
  "byMaterial": [{ "key": "Zirconio", "pieces": 7 }, …],
  "byProcedure":[{ "key": "Corona", "pieces": 3 }, …] }
```

**Qué cuenta.** La unidad es la pieza fresada **válida**: la suma de las verificaciones vigentes. No cuentan los
reprocesos (la misma pieza no se cuenta dos veces) ni lo revertido (`docs/reversion.md`), ni las piezas de una **orden cancelada**
(Sara, 22-dic-2026: no cuentan en la producción del cliente; el gasto de disco sigue en los reportes de discos). Si la
orden se reabre, vuelven a contar.

**Cómo se agrupa.**

- **Día / mes:** el día del laboratorio en que se verificó (a las 21:30 en Bogotá sigue siendo ese día aunque en UTC sea el siguiente).
- **Área:** el área **actual** de la orden (los reportes cuentan por el área del cliente de la orden; si Camila la corrige, las piezas se mueven).
- **Material:** el del disco con que se verificó. **Procedimiento:** el tipo de trabajo del procedimiento.
- **Ceros:** sin datos, cada día, cada mes y las dos áreas salen en 0. Material y procedimiento son listas abiertas: solo aparecen los que tuvieron piezas, de más a menos.

**Pendiente de confirmar con Camila: «diseño».** Se agrupa por procedimiento (hipótesis del issue #40). Si «diseño»
resulta ser otra cosa, es una agrupación más sobre el mismo conteo.

Errores: `REPORT_DATE_INVALID`, `REPORT_RANGE_INVALID`, `REPORT_RANGE_TOO_LONG` (422).

## Reportes de inventario y de discos (#41)

Todos bajo `/api/reports/inventory/…`, solo `ADMIN`. Filtran por `materialId` y `referenceId` (opcionales). Los que
miran un periodo exigen `from` y `to` (días del laboratorio, ambos incluidos, hasta 366 días; mismos errores `REPORT_*`).
Sin datos devuelven ceros y listas vacías. Los días se miden en la zona del laboratorio, no en UTC.

| Ruta                      | Qué da                                                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET stock`               | Existencias **ahora** por referencia: disponibles, en uso, retirados, mínimo y aviso de stock bajo, más `totals`.                                                                                             |
| `GET in-use`              | Discos **en producción ahora**: número, referencia, material, quién lo tiene, desde cuándo y `days` en uso (los de más días primero).                                                                         |
| `GET movements?from&to`   | Ingresos, entregas y devoluciones en orden cronológico (en un mismo día: ingresos, entregas, devoluciones), con `byType`. Un ingreso mueve su cantidad; una entrega o devolución, 1.                          |
| `GET usage-times?from&to` | Usos **terminados** en el periodo (por el día de la devolución): días de uso de cada uno, resultado (agotado/reutilizable) y promedios en general y por material. Entregado y devuelto el mismo día = 0 días. |
| `GET purchases?from&to`   | Compras por proveedor (por el día de la factura): facturas, discos y detalle por referencia, de más a menos discos. Con filtro de material o referencia solo cuenta lo que lo cumple.                         |

Los números de disco salen tal como se muestran (`#228`, `PM10`, `J01`); nunca el id interno. No hay precios ni datos de
pacientes. Las existencias son las mismas de `/api/inventory/stock`, aquí con filtro por referencia y totales.

## Exportación a Excel (#42)

Cada reporte tiene su versión `.xlsx` en la misma ruta con `/export` al final y **los mismos filtros** (solo `ADMIN`):

| Pantalla                | Archivo                                                                                                                                  |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `consolidated`          | `consolidated/export` → `consolidado_<desde>_<hasta>.xlsx` (hojas: Resumen, Por día, Por mes, Por área, Por material, Por procedimiento) |
| `inventory/stock`       | `inventory/stock/export` → `existencias_<hoy>.xlsx` (con fila de total)                                                                  |
| `inventory/in-use`      | `inventory/in-use/export` → `discos-en-uso_<hoy>.xlsx`                                                                                   |
| `inventory/movements`   | `inventory/movements/export` → `movimientos_<desde>_<hasta>.xlsx`                                                                        |
| `inventory/usage-times` | `inventory/usage-times/export` → `tiempos-de-uso_<desde>_<hasta>.xlsx` (hojas: Usos terminados, Promedios)                               |
| `inventory/purchases`   | `inventory/purchases/export` → `compras_<desde>_<hasta>.xlsx` (hojas: Proveedores, Detalle)                                              |

- **Mismos datos que la pantalla:** el export pide los datos a los mismos servicios que el reporte y solo les cambia el
  formato; no hay una segunda consulta que pueda diferir.
- **Sin datos de pacientes:** los reportes no traen órdenes, clientes ni pacientes (solo cantidades, materiales,
  referencias, números de disco, proveedores y el nombre de quien recibe el disco). Una prueba lo verifica.
- Las áreas salen como «Laboratorio»/«Clínica»; los números como números; encabezado en negrita. Un valor que empieza con
  `=` se escribe como texto, nunca como fórmula.
- Los errores (fechas inválidas, rango largo) responden JSON con el mismo código, no un archivo.
- La librería es `write-excel-file` (ya se usaba en las pruebas; pasó a dependencia de producción).

## Mis gráficas (#9)

Camila arma y guarda sus propias gráficas (módulo `charts`). Cada gráfica es configuración de quien la crea: solo la ve
y la cambia esa persona (una ajena responde `404 CHART_NOT_FOUND`), y borrarla la borra de verdad (no es un registro
de negocio ni se audita). Edgar no tiene gráficas: solo ve el tablero de producción.

| Ruta | Qué hace |
|---|---|
| `GET /api/charts` | Mis gráficas, la editada más recientemente primero |
| `POST /api/charts` | Guarda una: `name`, `metric`, `dimension`, `chartType` |
| `PATCH /api/charts/:id` | Edita cualquiera de esos campos |
| `DELETE /api/charts/:id` | La borra (`204`) |

La gráfica guarda **qué** mostrar; las cifras las calcula el frontend con los reportes de arriba en el periodo que se
elija al verla. Solo usa lo que el servidor ya calcula (decidido por Sara el 19-dic-2026):

| Métrica | Agrupaciones | De dónde salen |
|---|---|---|
| `VALID_PIECES` (piezas válidas) | `DAY`, `WEEK`, `MONTH`, `AREA`, `MATERIAL`, `PROCEDURE` | Consolidado |
| `AVAILABLE_DISCS` (discos disponibles, de ahora) | `REFERENCE`, `MATERIAL` | Existencias |

Una agrupación que la métrica no tiene responde `422 CHART_INVALID_DIMENSION`, también al editar solo una de las dos.
Tipos: `BAR`, `HBAR`, `LINE`, `AREA`, `PIE`, `DONUT`, `TABLE`.
