# Arquitectura — cocina y bodega

Diagramas editables (draw.io con iconos AWS):

- [kitchen-architecture.drawio](kitchen-architecture.drawio)
- [pantry-architecture.drawio](pantry-architecture.drawio)

OpenAPI de las HTTP públicas:

- [kitchen-service/docs/openapi.yaml](../kitchen-service/docs/openapi.yaml)
- [pantry-service/docs/openapi.yaml](../pantry-service/docs/openapi.yaml)

Los Mermaid de abajo siguen el mismo flujo que cada `.drawio`. Fuera de los dibujos: roles IAM y la alarma de CloudWatch de la DLQ.

---

## Cocina (`kitchen-service`)

Fuentes: [`kitchen-service/infra/kitchen.yaml`](../kitchen-service/infra/kitchen.yaml), [`kitchen-service/infra/realtime.yaml`](../kitchen-service/infra/realtime.yaml).

1. Cliente → API Gateway HTTP → Lambda `kitchen-http`
2. HTTP lee/escribe DynamoDB `kitchen-orders` y encola en SQS `orders.fifo`
3. La cola dispara Lambda `kitchen-worker` (batch 1); fallo de ejecución → DLQ `orders-dlq.fifo`
4. El worker invoca Lambda `pantry-allocate` y publica `kitchen.orders` en el bus `default`
5. EventBridge (`kitchen.orders` y `pantry.inventory`) → Lambda `kitchen-notifier` → API Gateway WebSocket
6. `$connect` / `$disconnect` → Lambda `kitchen-socket` → DynamoDB `kitchen-connections`
7. Function URL → Lambda `kitchen-assistant` → Bedrock (Nova Lite) y Knowledge Base (S3 del manual + S3 Vectors)

```mermaid
flowchart LR
  Client[Client]
  HttpApi[API_Gateway_HTTP]
  KitchenHttp[kitchen-http]
  OrdersDdb[(kitchen-orders)]
  OrdersFifo[orders.fifo]
  OrdersDlq[orders-dlq.fifo]
  Worker[kitchen-worker]
  Allocate[pantry-allocate]
  Bus[EventBridge_default]
  Notifier[kitchen-notifier]
  WsApi[API_Gateway_WebSocket]
  Socket[kitchen-socket]
  ConnDdb[(kitchen-connections)]
  Assistant[kitchen-assistant]
  Bedrock[Bedrock_Nova_Lite_KB]
  ManualS3[(S3_manual_vectors)]

  Client -->|"1 HTTP"| HttpApi --> KitchenHttp
  KitchenHttp -->|"2 read/write"| OrdersDdb
  KitchenHttp -->|"2 enqueue"| OrdersFifo
  OrdersFifo -->|"3 ESM batch 1"| Worker
  OrdersFifo -->|"3 on fail"| OrdersDlq
  Worker -->|"4 Invoke"| Allocate
  Worker -->|"4 kitchen.orders"| Bus
  Bus -->|"5"| Notifier --> WsApi
  WsApi -->|"6 connect/disconnect"| Socket --> ConnDdb
  Client -->|"7 Function URL"| Assistant --> Bedrock --> ManualS3
```

---

## Bodega (`pantry-service`)

Fuente: [`pantry-service/infra/pantry.yaml`](../pantry-service/infra/pantry.yaml).

1. Cliente → API Gateway HTTP → Lambda `pantry-http` → lectura en DynamoDB `pantry`
2. Cocina invoca Lambda `pantry-allocate` → escritura en la misma tabla
3. Si falta stock, allocate llama por HTTPS a la plaza (`MARKET_URL`)
4. Tras un descuento real, publica `inventory.changed` y `purchase.recorded` en el bus `default`
5. Lambda `pantry-seed` escribe el stock inicial (camino operativo, aparte del request)

```mermaid
flowchart LR
  Client[Client]
  Kitchen[Kitchen_worker]
  Market[Farmers_Market]
  HttpApi[API_Gateway_HTTP]
  PantryHttp[pantry-http]
  Allocate[pantry-allocate]
  Seed[pantry-seed]
  PantryDdb[(pantry)]
  Bus[EventBridge_default]

  Client -->|"1 GET"| HttpApi --> PantryHttp -->|"1 read"| PantryDdb
  Kitchen -->|"2 Invoke"| Allocate -->|"2 write"| PantryDdb
  Allocate -->|"3 HTTPS buy"| Market
  Allocate -->|"4 pantry.inventory"| Bus
  Seed -->|"5 initial stock"| PantryDdb
```
