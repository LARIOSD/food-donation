# Planificación — Servicios (cocina y bodega)

Este documento muestra cómo se organizó el trabajo de **backend** antes de programar. Es la entrada de lectura para un revisor de este repo: se lee solo. El detalle SDD está en [`docs/spec/`](spec/).

Este directorio es la raíz del repo de servicios tras un `git subtree split`. El cliente (frontend) vive en otro repo y no forma parte de esta planificación.

---

## 1. Problema

Un cliente pide entre 1 y 100 platos en un solo pedido vía `POST /orders`. Por cada plato la cocina elige una receta al azar, lo deja en cola y solo lo entrega cuando la bodega ha apartado **todos** sus ingredientes.

Si el inventario no alcanza, la bodega compra en la plaza. Una compra con `quantitySold` entero mayor que 0 es válida; si no cubre lo que falta, compra de nuevo. Si la plaza responde `0` (o un valor no entero válido), el plato falla: lo ya comprado en ese intento queda en la bodega y en el historial, pero **no** se consume para el plato fallido. El mismo `orderId` no debe descontar dos veces.

La bodega arranca con 5 unidades de cada ingrediente. La cocina tiene seis recetas. La bodega expone lectura de inventario y compras; la cocina expone órdenes, recetas y eventos para que un cliente externo pueda observar la jornada.

---

## 2. Especificación

Historias y criterios de aceptación (resumen). Detalle en [`docs/spec/spec.md`](spec/spec.md).

| Id | Historia | Criterio clave |
|----|----------|----------------|
| S1 | Pedir platos | `POST /orders` con `count` entero 1–100; respuesta con órdenes en cola |
| S2 | Asignar ingredientes | Allocate por `lambda:Invoke` (no HTTP); cuerpo `{ orderId, items }` |
| S3 | Éxito de asignación | Todos descontados; respuesta con `allocated` y `purchases` |
| S4 | Falta de stock | `{ ok: false, missing }`; sin descuento parcial; orden `failed` con `Falta: …` |
| S5 | Compra en la plaza | `quantitySold > 0` válido; recompra si no alcanza; `0` falla el plato |
| S6 | Idempotencia | El mismo `orderId` no descuenta dos veces |
| S7 | Inventario inicial | 5 de cada ingrediente; seis recetas en cocina |

---

## 3. Decisiones

Cada decisión tiene un porqué. Detalle de límites y contratos en [`docs/spec/plan.md`](spec/plan.md).

| Decisión | Por qué |
|----------|---------|
| Cocina y bodega como servicios separados | El pedido/cola y el inventario/compra cambian a ritmos distintos; un fallo de plaza no debe tumbar el API de pedidos |
| Un mensaje SQS por plato | Cada plato es una unidad de trabajo independiente; se puede reintentar sin rehacer el lote entero |
| Allocate por `lambda:Invoke`, no por `POST /allocate` | La asignación es un comando interno cocina→bodega; no es una API pública del cliente |
| Inventario en DynamoDB | Stock concurrente y claim/idempotencia por `orderId` encajan con un almacén clave-valor |
| Validación HTTP en Joi; regla en el servicio de aplicación | La forma del request se valida en el borde; el “todo o nada”, la compra y el fallo viven en un solo lugar de negocio |
| Lecturas HTTP de inventario, compras, órdenes y recetas | Un cliente externo observa la jornada sin conocer DynamoDB ni SQS |

```mermaid
sequenceDiagram
  participant Cliente
  participant Cocina
  participant Cola as SQS
  participant Bodega
  participant Plaza

  Cliente->>Cocina: POST /orders count
  Cocina->>Cola: un mensaje por plato
  Cola->>Cocina: processOrder
  Cocina->>Bodega: lambda Invoke allocate
  alt stock insuficiente
    Bodega->>Plaza: buy ingredient
    Plaza-->>Bodega: quantitySold
  end
  alt ok
    Bodega-->>Cocina: allocated purchases
    Cocina-->>Cliente: delivered
  else missing o compra 0
    Bodega-->>Cocina: ok false missing
    Cocina-->>Cliente: failed Falta
  end
```

---

## 4. Orden de tareas

Se construye de adentro hacia afuera: primero lo que otros dependen. Lista verificable en [`docs/spec/tasks.md`](spec/tasks.md).

1. **Bodega** — inventario inicial, compra en plaza, allocate idempotente y todo-o-nada; lecturas de inventario y compras (cierra S2–S7).
2. **Cocina** — `POST /orders`, recetas, cola SQS, invoke a allocate, estados `queued` → `preparing` → `delivered` / `failed`; lecturas de órdenes, recetas y eventos (cierra S1, S4, S7).

Cada tarea del detalle apunta al criterio `S*` que la cierra. No hay tareas del tipo “crear carpeta `src`”.
