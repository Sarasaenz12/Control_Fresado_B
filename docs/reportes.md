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
reprocesos (la misma pieza no se cuenta dos veces) ni lo revertido (`docs/reversion.md`).

**Cómo se agrupa.**

- **Día / mes:** el día del laboratorio en que se verificó (a las 21:30 en Bogotá sigue siendo ese día aunque en UTC sea el siguiente).
- **Área:** el área **actual** de la orden (los reportes cuentan por el área del cliente de la orden; si Camila la corrige, las piezas se mueven).
- **Material:** el del disco con que se verificó. **Procedimiento:** el tipo de trabajo del procedimiento.
- **Ceros:** sin datos, cada día, cada mes y las dos áreas salen en 0. Material y procedimiento son listas abiertas: solo aparecen los que tuvieron piezas, de más a menos.

**Pendiente de confirmar con Camila: «diseño».** Se agrupa por procedimiento (hipótesis del issue #40). Si «diseño»
resulta ser otra cosa, es una agrupación más sobre el mismo conteo.

Errores: `REPORT_DATE_INVALID`, `REPORT_RANGE_INVALID`, `REPORT_RANGE_TOO_LONG` (422).
