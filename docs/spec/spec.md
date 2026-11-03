# Especificación — Servicios (cocina y bodega)

Comportamiento esperado y criterios de aceptación del backend. Sin tecnología de implementación. Fuente de verdad de producto para este repo; el código debe cumplir estos casos. Resumen en [`docs/PLANNING.md`](../PLANNING.md).

## Actores

- **Cliente:** pide platos por HTTP y consulta el estado (puede ser un frontend u otro consumidor).
- **Cocina:** recibe el pedido, elige receta, encola y prepara cada plato.
- **Bodega:** inventaria, compra en la plaza y aparta ingredientes por plato.
- **Plaza:** vende unidades de un ingrediente bajo demanda.

## Historias y criterios

### S1 — Pedir platos

**Historia:** Como cliente, pido N platos para que la cocina los encole.

**Criterios:**

- `POST /orders` acepta `{ "count": N }` con N entero de 1 a 100.
- La respuesta incluye las órdenes creadas, cada una en cola.
- Cada plato se procesa de forma independiente (una unidad de trabajo por plato).

### S2 — Asignar ingredientes

**Historia:** Como cocina, pido a la bodega que aparte los ingredientes de un plato.

**Criterios:**

- La asignación no se expone como `POST /allocate` público HTTP.
- El comando de asignación lleva `{ "orderId": string, "items": [{ "ingredient": string, "quantity": number }] }`.
- Un cuerpo inválido se rechaza.

### S3 — Éxito de asignación

**Historia:** Como cocina, recibo confirmación cuando todos los ingredientes quedaron apartados.

**Criterios:**

- Si hay stock (tras compras si hace falta) para todos los ítems, la bodega descuenta todos.
- La respuesta de éxito incluye `allocated` y `purchases` (puede ser lista vacía si no hubo compra).
- El plato solo se considera entregable cuando la asignación fue exitosa.

### S4 — Falta de stock / fallo de compra

**Historia:** Como cocina, sé qué faltó cuando el plato no se puede completar.

**Criterios:**

- Si no se puede completar la asignación, la bodega responde `{ "ok": false, "missing": [...] }`.
- En ese caso no se descuenta ningún ingrediente de ese plato.
- La cocina deja la orden en estado `failed` con un mensaje `Falta: <ingredientes>` (por ejemplo `Falta: chicken`).

### S5 — Compra en la plaza

**Historia:** Como bodega, compro lo que falta antes de apartar el plato.

**Criterios:**

- Una compra es válida solo si `quantitySold` es un entero mayor que 0.
- Si `quantitySold` es menor a lo que falta, la bodega compra de nuevo hasta cubrir o fallar.
- Si `quantitySold` es `0` (o no es un entero válido mayor que 0), el plato falla.
- Lo ya comprado en ese intento permanece en la bodega y en el historial de compras; no se consume para el plato fallido.

### S6 — Idempotencia por orderId

**Historia:** Como sistema, el mismo plato no descuenta el inventario dos veces.

**Criterios:**

- Si ya existe una asignación exitosa para un `orderId`, un segundo intento del mismo `orderId` devuelve esa asignación y no vuelve a descontar.

### S7 — Inventario y recetas base

**Historia:** Como operación, arranco con stock y carta conocidos.

**Criterios:**

- El inventario inicial es 5 unidades de cada ingrediente.
- La cocina dispone de seis recetas.
- La bodega expone lectura de inventario y de historial de compras.
- La cocina expone listados de órdenes, recetas y eventos por orden.

## Casos de borde (checklist)

| Caso | Resultado esperado |
|------|--------------------|
| `count` fuera de 1–100 | Rechazo de validación |
| Stock suficiente sin compra | Asignación OK, `purchases` vacío o sin compras nuevas |
| Stock parcial; plaza vende en tramos | Recompras hasta cubrir; luego descuento completo |
| Plaza responde `quantitySold: 0` | `ok: false`, sin descuento del plato; compras previas del intento quedan en bodega |
| Reintento del mismo `orderId` tras éxito | Misma asignación; sin segundo descuento |
| Varios platos del mismo pedido | Cada uno con su `orderId` y su resultado independiente |
