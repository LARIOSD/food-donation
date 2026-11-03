# Plan técnico — Servicios (cocina y bodega)

Límites del backend, contratos y decisiones. Cumple [`spec.md`](spec.md). Resumen en [`docs/PLANNING.md`](../PLANNING.md).

## Paquetes

| Paquete | Puerto local | Responsabilidad |
|---------|--------------|-----------------|
| `pantry-service` | 3001 | Inventario, compra en plaza, allocate |
| `kitchen-service` | 3002 | Pedidos, recetas, cola, preparación, estados |

Local: DynamoDB Local (8000) y ElasticMQ (9324) vía `docker compose` en la raíz de este repo. El frontend no forma parte de este compose.

## Arquitectura por servicio

Cocina y bodega usan **puertos y adaptadores**:

- Validación HTTP (params, query, body) en schemas Joi, ejecutada en el middleware de cada ruta.
- Regla de negocio en `src/application/*.service.ts`.
- DynamoDB, SQS, cliente HTTP de la plaza e invoke Lambda solo desde adaptadores.

```mermaid
flowchart LR
  subgraph kitchen [kitchen-service]
    API[API POST /orders]
    AppK[application]
    SQS[(SQS)]
    AppK --> SQS
    API --> AppK
  end
  subgraph pantry [pantry-service]
    Alloc[allocate invoke]
    AppP[application]
    DDB[(DynamoDB)]
    Market[Plaza HTTP]
    Alloc --> AppP
    AppP --> DDB
    AppP --> Market
  end
  AppK -->|lambda Invoke| Alloc
  Client[cliente HTTP] --> API
  Client --> pantry
```

## Contratos

### Cocina — pedidos

`POST /orders`

```json
{ "count": 5 }
```

- `count`: entero 1–100.
- Respuesta: órdenes en cola (p. ej. 202 con `created`).
- Cada orden se procesa con un mensaje SQS.

Lecturas públicas relevantes: `GET /orders`, `GET /orders/{id}/events`, `GET /recipes`, `GET /health`.

### Bodega — allocate (interno)

No hay `POST /allocate` HTTP público. La cocina invoca la función `pantry-allocate` con:

```json
{
  "orderId": "ord_123",
  "items": [{ "ingredient": "tomato", "quantity": 1 }]
}
```

| Resultado | Forma |
|-----------|--------|
| Éxito | Todos descontados; incluye `allocated` y `purchases` |
| Falta | `{ "ok": false, "missing": [...] }` sin descuento parcial |
| Cuerpo inválido | La Lambda rechaza la petición |

Lecturas públicas relevantes: `GET /inventory`, `GET /purchases`, `GET /health`.

### Plaza

`GET https://recruitment.alegra.com/api/farmers-market/buy?ingredient=<name>`

- `quantitySold` entero > 0 → compra válida.
- Menor a lo faltante → recompra.
- `0` o no entero válido → el plato falla; lo comprado en el intento queda en bodega e historial.

## Decisiones (con porqué)

| Decisión | Motivo |
|----------|--------|
| Dos microservicios | Separar ciclo de pedido/cola del ciclo de inventario/compra |
| Un mensaje SQS por plato | Reintento y fallo aislados por orden |
| `lambda:Invoke` para allocate | Comando interno; el cliente no llama a la bodega para apartar |
| DynamoDB para inventario | Claim e idempotencia por `orderId`; stock concurrente |
| Stock inicial 5 (`INITIAL_STOCK`) | Cumple S7 sin hardcode disperso |
| Seis recetas en dominio de cocina | Carta fija del reto (Tomato Rice, Lemon Chicken, …) |
| Joi en el borde, servicio en el centro | Forma vs. regla de negocio en un solo sitio cada una |

## Qué queda fuera de este plan

- UI del gerente (otro repo).
- Detalle de despliegue CloudFormation y CORS (README de este repo).
- Features de analítica o asistente: no son criterios S1–S7; no bloquean el contrato de donación.
