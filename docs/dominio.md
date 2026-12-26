# Reglas del dominio (resumen para el backend)

Decididas por Sara; no reabrir sin que lo pida. Detalle y motivos en el repositorio de documentación de Vantia.

1. Camila asigna el **número de disco antes de entregarlo**. Hay **una serie consecutiva por tipo**: zirconio entero (`#228`…), PMMA `PM##` y clínica `J##` (decisión de Sara, 11-dic-2026). Dentro de cada serie el siguiente es el mayor usado + 1 y **no se reutilizan** números, ni de discos retirados ni abandonados por corrección. Los códigos históricos alfanuméricos se conservan aparte. *(Por precisar al construir M3: de dónde sale el prefijo al asignar y qué cubre `J##`.)*
2. El número se corrige solo por Camila, con motivo, hacia un número libre; el abandonado queda "quemado".
3. Estados del disco: disponible → en uso → retirado (+ eliminado como estado físico, no borrado). Un disco puede tener **varios periodos de uso** (entrega → devolución).
4. Devolución: fecha final obligatoria; Camila elige "agotado, retirar" o "reutilizable, volver a disponible" (mismo número).
5. Inventario por **referencia** (material + marca + tipo + diámetro + altura + color). Cada ingreso lleva proveedor y número de factura (único por proveedor), fecha y adjunto opcional. Sin ubicaciones de ingreso ni precios.
6. Orden: llega siempre autorizada; el pago no bloquea nada. Un procedimiento "pendiente de cotización" avanza y se verifica igual (Sara, 25-dic-2026); existe "rechazado" (lo marca solo Camila). Área de la orden: laboratorio o clínica (las importadas son laboratorio; Camila puede cambiarla, con registro).
7. Producción: Recibida → En producción → Lista → Entregada. Edgar puede retroceder entre las tres primeras; solo Camila reabre Entregada, con motivo.
8. Roles: Camila (ADMIN) todo; Edgar (TECHNICIAN) sus órdenes, sus discos asignados y su historial, solo lectura de lo demás.
9. Unidad de conteo: pieza fresada válida (no diente).
10. Fuera de V1: integración con la fresadora, desgaste/capacidad restante, notificaciones externas, facturación fiscal. Los precios y cobros sí entran (21-dic-2026); el catálogo está en `productos.md`.
11. Lo inventado nunca entra: la lectura automática (OCR) no completa datos faltantes.

## Alcance de Edgar (laboratorio)

Decisión de Sara, 11-dic-2026: Edgar (`TECHNICIAN`) **solo ve el tablero de producción, nada más**. No hay «Mis discos» ni historial propio; no consulta discos, existencias, ingresos ni catálogos. Lo que haga en el tablero se audita como cualquier cambio. Camila (`ADMIN`) conserva todo.
