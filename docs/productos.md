# Catálogo de productos y precios

Módulo `products` (paso 2 del portal de pedidos). Lo que VANTIA ofrece a sus clientes. Solo `ADMIN`: el técnico del laboratorio no ve precios.

## Una ficha, una versión por público

Un **producto** tiene una sola ficha (categoría, material, nivel estético y foto) y una **versión por público**:

| Público (`versions.*`) | Segmento en la URL  | Quién es                                                                                  | Precio            |
| ---------------------- | ------------------- | ----------------------------------------------------------------------------------------- | ----------------- |
| `DOCTOR`               | `doctor`            | Doctor                                                                                    | Sí, o «A cotizar» |
| `DENTAL_TECHNICIAN`    | `dental-technician` | Técnico-cliente, que compra con su lista. No es el técnico del laboratorio (`TECHNICIAN`) | Sí, o «A cotizar» |
| `PUBLIC`               | `public`            | Pacientes                                                                                 | Nunca             |

Cada versión tiene `name`, `summary` (la frase corta de la tarjeta), `description`, `note`, `facts` (detalles cortos) y `active`. Un producto puede tener solo algunas versiones; la que falta sale como `null`.

Categorías: `CROWN` (coronas), `VENEER` (carillas), `INLAY` (incrustaciones), `PROVISIONAL` (provisionales), `TITANIUM` (componentes de titanio), `DIAGNOSTIC` (diagnóstico digital), `SERVICE` (los demás servicios). Doctores y técnicos ven las tres últimas juntas como «Servicios».

`position` es el lugar del producto dentro de su categoría en el catálogo; sin él va al final, por nombre.

## Qué se le pregunta al cliente (`questions`)

Al pedir un producto en el catálogo se pregunta lo mismo que en el formulario. Cada producto dice cuál juego de preguntas lleva; Camila lo elige en la ficha y, si no lo dice al crearlo, sale de la categoría (coronas → `CROWN`; carillas e incrustaciones → `PER_TOOTH`; provisionales → `PROVISIONAL`; lo demás → `QUANTITY`).

| Valor                | Qué pregunta                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `CROWN`              | Dientes, si va sobre diente o sobre implante, encía adicional, apoyos y color                 |
| `TOOTH`              | Dientes, apoyos y color (cofias)                                                              |
| `PER_TOOTH`          | Dientes y color (carillas, incrustaciones, integración gingival)                              |
| `PROVISIONAL`        | Dientes, apoyos y color entre A1, A2, A3 y B1                                                 |
| `SUPPORT`            | Dientes y color. Es un apoyo adicional: se ofrece dentro de `CROWN`, `TOOTH` y `PROVISIONAL`  |
| `GINGIVA`            | Dientes y color. Es la encía adicional que se ofrece dentro de `CROWN`: la CAD/CAM por diente |
| `COLOR_SERVICE`      | Nada: se agenda la cita. Es la toma de color: se ofrece a quien no sabe el color              |
| `ANODIZING`          | Color del anodizado (barra)                                                                   |
| `ABUTMENT_COLOR`     | Dientes y uno o dos colores de anodizado; cada color se cobra por abutment                    |
| `ABUTMENT`           | Información del implante digital o análoga, dientes y scan body                               |
| `TOOTH_SERVICE`      | Solo los dientes (caracterizaciones): cada uno se cobra como una unidad                       |
| `IMPLANT_PARTS`      | Cantidad e información del implante; con la análoga se ofrece la asistencia                   |
| `MODEL_PRINT`        | Cantidad. Exige STL                                                                           |
| `ARTICULATED_MODELS` | Nada más. Exige STL                                                                           |
| `IMPRESSION_MODELS`  | Cantidad. El cliente hace llegar la impresión                                                 |
| `ASSISTANCE`         | Nada: se agenda. Se ofrece dentro de `IMPLANT_PARTS`                                          |
| `MODEL_SCAN`         | Cantidad de modelos e indicaciones                                                            |
| `PATIENT_SCAN`       | Día en que le interesa                                                                        |
| `QUANTITY`           | Cantidad                                                                                      |

## Endpoints

| Endpoint                                         | Qué hace                                                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/products`                              | Catálogo completo, por categoría y nombre, con lo apagado incluido                                                                   |
| `GET /api/products/:id`                          | Un producto                                                                                                                          |
| `POST /api/products`                             | `{ category, questions?, material?, aestheticLevel?, versions: { DOCTOR?, DENTAL_TECHNICIAN?, PUBLIC? } }`, con al menos una versión |
| `PATCH /api/products/:id`                        | `{ category?, questions?, material?, aestheticLevel? }`                                                                              |
| `PUT /api/products/:id/versions/:audience`       | Guarda la versión completa de un público (la crea si no existía)                                                                     |
| `PUT /api/products/:id/photo`                    | Sube o reemplaza la foto (campo `file`, PNG o JPEG, máximo `MAX_UPLOAD_BYTES`)                                                       |
| `GET /api/products/:id/photo` · `DELETE …/photo` | Devuelve o quita la foto                                                                                                             |

## Reglas

- **Nivel estético (`aestheticLevel`):** las estrellas del catálogo, entero de 1 a 5, o `null` si no aplica. Es uno por producto. En los zirconios: NT 1, LT 2, HT 3, XT 4, Extra Estética 5.
- **Precio:** pesos colombianos, entero mayor que cero. `price: null` = **«A cotizar»** (`quoteOnly: true`). No enviar el precio es un olvido y se rechaza (`422 PRODUCT_PRICE_REQUIRED`). La versión pública no lo acepta (`422 PRODUCT_PRICE_NOT_ALLOWED`; la base también lo impide).
- **Los precios son independientes:** cambiar el del doctor no toca el del técnico-cliente. Hay solo dos listas; no hay precios por cliente.
- **Nombre único por público**, sin distinguir mayúsculas, tildes ni espacios (`409 PRODUCT_NAME_EXISTS`).
- **No se borra, se apaga** (`active: false`): las órdenes viejas siguen mostrando el producto.
- **Historial de precios:** cada cambio queda en la bitácora con quién, cuándo, antes y después. Se lee con `GET /api/audit?entity=Product&entityId=<id>&action=PRODUCT_PRICE_CHANGED`. La primera entrada de cada público es su precio inicial (`before: null`).

## Transición

Hasta el día del cambio, **el precio que se cobra es el del Sheet** que usa el Apps Script. Los de este catálogo son preparación: las órdenes hechas a mano en Vantia ya toman su precio de aquí (`PriceList`); las de la hoja conservan el del script.
