# Reglas del dominio (resumen para el backend)

Decididas por Sara; no reabrir sin que lo pida. Detalle y motivos en el repositorio de documentación de Vantia.

1. Camila asigna el **número de disco antes de entregarlo**. Un solo contador entero global (zirconio y PMMA); el siguiente es el mayor entero usado + 1. **No se reutilizan** números, ni de discos retirados ni abandonados por corrección. Los códigos históricos alfanuméricos (`PM01`, `#191JG`…) se conservan aparte, fuera del contador. *(Regla nueva hacia adelante, pendiente de confirmar con Camila.)*
2. El número se corrige solo por Camila, con motivo, hacia un número libre; el abandonado queda "quemado".
3. Estados del disco: disponible → en uso → retirado (+ eliminado como estado físico, no borrado). Un disco puede tener **varios periodos de uso** (entrega → devolución).
4. Devolución: fecha final obligatoria; Camila elige "agotado, retirar" o "reutilizable, volver a disponible" (mismo número).
5. Inventario por **referencia** (material + marca + tipo + diámetro + altura + color). Cada ingreso lleva proveedor y número de factura (único por proveedor), fecha y adjunto opcional. Sin ubicaciones de ingreso ni precios.
6. Orden: llega siempre autorizada; el pago no bloquea nada. Solo el procedimiento "pendiente de cotización" espera; existe "rechazado" (lo marca solo Camila). Área de la orden: laboratorio o clínica (las importadas son laboratorio; Camila puede cambiarla, con registro).
7. Producción: Recibida → En producción → Lista → Entregada. Edgar puede retroceder entre las tres primeras; solo Camila reabre Entregada, con motivo.
8. Roles: Camila (ADMIN) todo; Edgar (TECHNICIAN) sus órdenes, sus discos asignados y su historial, solo lectura de lo demás.
9. Unidad de conteo: pieza fresada válida (no diente).
10. Fuera de V1: integración con la fresadora, desgaste/capacidad restante, notificaciones externas, facturación fiscal, precios y cobros.
11. Lo inventado nunca entra: la lectura automática (OCR) no completa datos faltantes.
