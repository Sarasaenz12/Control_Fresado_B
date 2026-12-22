# Salida a la hoja «Control de discos» (formulario de Camila)

Cada fresado verificado (y cada reproceso) se escribe como una fila en la hoja que Camila llenaba a mano en el
Google Form. Así se acaba la doble digitación: se verifica **una vez** en Vantia y la hoja se llena sola.

## Cómo funciona (cola persistente)

1. **Se encola** cada fresado verificado o reproceso desde `FORM_LOG_FROM`, **una sola vez** (clave única
   `VERIFICATION:<id>` / `REPROCESS:<id>`). La fila queda ya armada en la tabla `FormLogExport`.
2. **Se envía por lotes** a Google. Si Google falla, la fila **queda pendiente** y se reintenta con espera creciente
   (1, 2, 4, 8… minutos, tope 1 hora). Nunca se abandona.
3. **Un fallo de Google jamás bloquea la app**: la verificación ya quedó guardada en la base antes de que se piense
   en la hoja. El proceso en segundo plano registra el aviso y sigue.

**Idempotente en dos capas:** la cola ignora una clave repetida, y antes de agregar filas el escritor lee la columna
**S** de la hoja y no escribe una clave que ya esté (así, si Google escribió pero la respuesta se perdió, el
reintento no duplica). La columna S guarda esa clave y se puede ocultar.

## Qué lleva cada columna (A–R)

| Col. | Encabezado del formulario | Qué se escribe |
|---|---|---|
| A | Marca temporal | Cuándo se verificó (`dd/mm/aaaa hh:mm:ss`, hora del laboratorio) |
| B | Fecha | El día (`dd/mm/aaaa`) |
| C | Número de Disco | `#228`, `PM10`, `J01` |
| D | Número de Orden | `00026` o `D001` |
| E | Nombre del Cliente/Paciente | El **doctor / responsable** de la orden (Vantia no guarda pacientes) |
| F | Cantidad de Unidades | Piezas verificadas |
| G | Observaciones | Vacío; en un reproceso, `Reproceso: <motivo>` |
| H | Tipo de trabajo | El procedimiento |
| I | Ubicación | `Laboratorio` o `Clínica` (el área de la orden) |
| J | Marca | La del disco |
| K | Color | El de la orden (`VITA B3`); vacío si no lo dice |
| L | Dientes | Los de la orden (`22,23`); vacío si no los dice |
| M | Tipo de disco | El de la referencia del disco |
| N | Altura Disco | En mm |
| O–R | Columnas sin nombre | **Vacías** (decisión de Sara) |

Lo que la orden no dice queda vacío: nunca se inventa. Un texto que empiece por `= + - @` se escribe con `'` delante
para que Google no lo trate como fórmula.

## API (solo `ADMIN`)

- `POST /api/form-log/run` — encola lo nuevo y envía lo pendiente. Se puede repetir sin riesgo. Devuelve
  `{ enqueued, sent, failed, unresolved }` (`unresolved`: fresados a los que les falta un dato, p. ej. disco sin
  número; se reintentan solos).
- `GET /api/form-log/status` — `{ pending, sent, oldestPendingAt, lastError }`.

## Configuración (variables de entorno)

| Variable | Qué es |
|---|---|
| `FORM_LOG_SHEET_ID` | Id de la hoja «Control de discos» (no es la de órdenes) |
| `FORM_LOG_TAB` | Pestaña (por defecto `Respuestas de formulario 1`) |
| `FORM_LOG_FROM` | Primer día (`AAAA-MM-DD`) desde el que se escribe: **sin ella no sale nada**, para no volcar datos de prueba a la hoja real |
| `FORM_LOG_INTERVAL_SECONDS` | Cada cuánto se envía solo (por defecto 60; `0` = solo a mano) |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` | Las mismas credenciales de la lectura de órdenes |

La cuenta de servicio necesita permiso de **edición** en la hoja de salida (la de órdenes basta en solo lectura).
Si falta algo, la corrida avisa qué (`FORM_LOG_NOT_CONFIGURED`) y no hace nada.

## Pendientes de confirmar

- **Formato de fecha/hora:** se escribe `dd/mm/aaaa` con `USER_ENTERED`; si la hoja está en otra configuración regional
  Google puede interpretarla distinto. Confirmar mirando las primeras filas.
- **Color:** se usa el color de la orden (`VITA B3`), no el color de la referencia del disco.
- **Hoja «Salida de zirconio» (inventario):** tiene otra estructura (bloques por tipo de ingreso); su salida no está
  construida y se decide aparte.
- Una sola instancia del servidor envía a la vez; con varias, la clave en la columna S evita duplicar igualmente.
