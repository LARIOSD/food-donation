# Servicios

Planificación y especificación (SDD): [docs/PLANNING.md](docs/PLANNING.md).

Cocina (`kitchen-service`, puerto **3002**) y bodega (`pantry-service`, puerto **3001**). El proceso local escucha con `node:http`. En AWS el mismo `handleHttp` atiende la HTTP API de API Gateway, payload 2.0. No hay Express.

Este directorio es la raíz del repo de backend tras un `git subtree split --prefix=services`. El frontend corre en otro repo y no forma parte de este compose.

Un cambio que solo toca un README no despliega. Si cocina y bodega cambian juntas, el pipeline despliega bodega primero: cocina lee los exports `PantryAllocateFunctionArn` y `PantryHttpUrl` y falla si faltan. En `workflow_dispatch` se despliegan ambos paquetes.

## Estructura

En cada servicio, la raíz de `src/` solo tiene el arranque (`index.ts`), los entrypoints Lambda que CloudFormation apunta (`lambda.ts`, `*-lambda.ts` como reexport) y lo transversal (`config`, `errors`). El cuerpo de cada canal de entrada vive en `presentation/` (`api`, `worker`, `realtime`, …). DynamoDB, SQS, Axios y el retry de integraciones viven en `adapters/`.

OpenAPI HTTP: [kitchen-service/docs/openapi.yaml](kitchen-service/docs/openapi.yaml), [pantry-service/docs/openapi.yaml](pantry-service/docs/openapi.yaml). Arquitectura (Mermaid + draw.io): [docs/architecture.md](docs/architecture.md).

## Rutas públicas

Cocina, HTTP API:

- `GET /health`
- `GET /recipes`
- `GET /orders`
- `GET /orders/{id}/events`
- `POST /orders` responde **202** y `{ "created": [...] }`. No prepara el plato en esa invocación.

`POST /orders` acepta el header `Idempotency-Key` (1 a 128 caracteres, validado en el schema). La clave se guarda con los id ya creados antes de seguir encolando. Un reintento reutiliza esos id y encola solo los que faltan.

`POST /assistant` no está en esa HTTP API. Sale por la Function URL de la Lambda del asistente (timeout 90 s). CORS usa `CORS_ORIGINS`. El cuerpo lleva exactamente uno de `messages`, `confirm`, `preview` o `report`.

## Previsión e informe

La cocina sortea la receta al azar y no mira el stock al pedir. Pedir una cantidad a ciegas no dice cuántos menús cabrían sin plaza; el cierre muestra barras, no por qué un plato falló si la plaza ya había vendido algo.

`POST /assistant` con `{ "preview": { "count": 5 } }` corre 100 sorteos de ese lote sobre el inventario actual y la evidencia de la jornada (fallos `Falta: …` y compras parciales). Un menú cabe sin comprar si, para cada ingrediente, la suma pedida no pasa el stock. Además clasifica los sorteos cortos: riesgo de plaza (el faltante ya tumbó un plato), plaza desconocida (sin evidencia; no inventa probabilidad) y compras donde `quantityBought` fue menor que lo pedido. El texto del preview es determinista (sin Bedrock). No escribe DynamoDB ni encola. El chat usa la misma cuenta con la herramienta `assessBatch` antes de `proposeOrders`.

`POST /assistant` con `{ "report": true }` arma fallos por ingrediente, compras, el cruce entre ambos y el asesor de lote para 5 platos. Una compra no trae `orderId`: el texto no atribuye una compra a una orden. Si aún no hay entregados ni fallidos, responde sin llamar al modelo. Si hay cierre, Nova Lite (`BEDROCK_MODEL_ID`, por defecto `amazon.nova-lite-v1:0`) solo redacta esos hechos.

No se añade otro servicio de AWS: el dato ya está en las órdenes y en la bodega; el modelo solo redacta el informe y el chat.

Bodega, HTTP API:

- `GET /health`
- `GET /inventory`
- `GET /purchases`

`POST /allocate` no está en la HTTP API. El worker de cocina invoca la Lambda `pantry-allocate` con `lambda:InvokeFunction`. El cuerpo es `{ "orderId", "items": [{ "ingredient", "quantity" }] }`. El mismo `orderId` no descuenta dos veces.

## Eventos

Bus por defecto de EventBridge. Cocina (`kitchen.orders`): `order.preparing`, `order.allocated`, `order.purchased`, `order.delivered`, `order.failed`. Bodega (`pantry.inventory`), tras un allocate que sí descontó: `inventory.changed` y `purchase.recorded`.

El mensaje de WebSocket es `{ "id", "detailType", "detail" }`. El cliente descarta un `id` repetido. Si `PostToConnection` responde 410, se borra ese `connectionId`.

## Cola

FIFO `orders.fifo`, `ContentBasedDeduplication: false`. `MessageGroupId` y `MessageDeduplicationId` son el `orderId`. Hay DLQ con `maxReceiveCount: 3`: si la ejecución del worker falla tras tres entregas, el mensaje va a la DLQ. Cada ejecución hace un solo `Invoke` a `allocate`; un timeout no se reintenta dentro del proceso porque no prueba que la bodega no haya descontado. Un `ok: false` o un `FunctionError` tampoco se reintenta. El worker es el event source mapping (timeout 120 s, visibility de la cola 180 s). No hay bucle `ReceiveMessage` ni cola de stock. La alarma de la DLQ existe; no tiene acción SNS configurada.

## Variables

Sin access keys en el código. En AWS la Lambda usa su rol. `CORS_ORIGINS` es una lista separada por comas. En local: `http://localhost:8080`. No uses `*`.

Cocina: `PORT`, `PANTRY_URL`, `PANTRY_ALLOCATE_FUNCTION_ARN`, `KITCHEN_ORDERS_TABLE`, `SQS_ORDERS_QUEUE_URL`, `SQS_REGION`, `SQS_ENDPOINT` (solo local), `EVENT_BUS_NAME` (`default`), `BEDROCK_MODEL_ID`, `JOURNEY_KNOWLEDGE_BASE_ID`, `MANUAL_BUCKET`.

Bodega: `PORT`, `PANTRY_TABLE`, `DYNAMO_REGION`, `DYNAMO_ENDPOINT` (solo local), `INITIAL_STOCK`, `MARKET_URL`, `EVENT_BUS_NAME`.

La tabla la crea CloudFormation. En local, la tabla y el seed son scripts explícitos:

```bash
pnpm run create-orders-table
pnpm run seed
```

El seed inserta stock solo si el ítem no existe.

## Manual

El manual vive en un bucket distinto al del frontend: `recipes/r1.md` … `recipes/r6.md` y `rules/jornada.md`, con metadatos `type` y `recipeId`. El contenido sale de las recetas y de las reglas de la jornada que ya están en el código. La Knowledge Base usa Titan Text Embeddings V2 (`amazon.titan-embed-text-v2:0`, 1024 dimensiones) y S3 Vectors (`AWS::S3Vectors::VectorBucket`, `AWS::S3Vectors::Index`, `AWS::Bedrock::KnowledgeBase` con `S3_VECTORS`). S3 Vectors hace búsqueda semántica, no híbrida: es una limitación del almacén, no un bucket vacío. `s3:ObjectCreated` en ese bucket llama a `StartIngestionJob`. Si `Retrieve` falla, el chat sigue con las otras herramientas. `proposeOrders` no crea la orden.

## Arranque local

Desde esta carpeta (`services/`):

```bash
docker compose up --build
```

DynamoDB Local 2.6.0 en el **8000**, ElasticMQ 1.6.12 en el **9324**, bodega en el **3001** y cocina en el **3002**. `CORS_ORIGINS` es `http://localhost:8080`. No incluye el frontend: ese corre aparte en el puerto **8080**. El worker no hace long polling: se prueba con un evento SQS de fixture.

## Despliegue AWS

Orden: bodega (`pantry`), luego cocina (`kitchen`) y realtime (`kitchen-realtime`). Cocina falla si faltan `PantryAllocateFunctionArn` o `PantryHttpUrl`.

Variables de GitHub (vars, no secrets): `AWS_DEPLOY_ROLE_ARN`, `AWS_REGION`, `CFN_ARTIFACT_BUCKET`, `CORS_ORIGINS`, `BEDROCK_MODEL_ID` (default `amazon.nova-lite-v1:0`). El workflow asume el rol por OIDC.

Tras el primer deploy del frontend, copia el export `FrontendUrl` a `CORS_ORIGINS` en este repo y redespliega bodega y cocina (`workflow_dispatch` o un cambio real en cada paquete).

El trust del rol debe permitir los dos repos: `repo:ORG/backend:ref:refs/heads/main` y `repo:ORG/frontend:ref:refs/heads/main`.
