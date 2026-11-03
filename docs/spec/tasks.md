# Tareas — Servicios (cocina y bodega)

Orden de construcción por dependencia. Cada tarea cierra uno o más criterios de [`spec.md`](spec.md). No incluye trabajo de andamiaje vacío (“crear carpeta `src`”).

## Fase A — Bodega (`pantry-service`)

| Id | Tarea | Cierra |
|----|-------|--------|
| T1 | Inventario en DynamoDB con stock inicial 5 por ingrediente | S7 |
| T2 | Adaptador de compra a la plaza; aceptar solo `quantitySold` entero > 0; recomprar si no alcanza | S5 |
| T3 | Allocate: claim / lectura de asignación existente por `orderId` (idempotencia) | S6 |
| T4 | Allocate: comprar lo faltante, descontar todo-o-nada; si falla, `{ ok: false, missing }` sin descuento del plato; compras del intento quedan en stock e historial | S2, S3, S4, S5 |
| T5 | Exponer lectura de inventario y de historial de compras | S7 |

**Verificación de fase:** allocate éxito, allocate con plaza en 0, segundo allocate del mismo `orderId` sin segundo descuento.

## Fase B — Cocina (`kitchen-service`)

| Id | Tarea | Cierra |
|----|-------|--------|
| T6 | Seis recetas en dominio | S7 |
| T7 | `POST /orders` con `count` 1–100; crear órdenes en cola | S1 |
| T8 | Encolar un mensaje SQS por plato | S1 |
| T9 | Procesar orden: invocar allocate; en éxito avanzar a preparación y entrega | S2, S3 |
| T10 | En fallo de allocate: estado `failed` con mensaje `Falta: …` | S4 |
| T11 | Exponer listados de órdenes, recetas y eventos por orden | S7 |

**Verificación de fase:** pedido de N platos crea N trabajos; fallo de bodega deja `failed` con `Falta:`; plato exitoso termina entregado.

## Orden resumido

```
T1 → T2 → T3 → T4 → T5
                  ↓
            T6 → T7 → T8 → T9 → T10 → T11
```

Bodega primero (sin allocate no hay cocina útil). Cocina después.
