---
name: joi-api-schema
description: Adds a Joi request schema under presentation/api/schemas and registers validateRequest on the route. Use when adding or changing a GET, POST, PUT or DELETE on this service.
---

# Schema Joi del API

Lee `.cursor/rules/typescript/joi-schemas.mdc` antes de editar.

## Pasos

1. Crea `src/presentation/api/schemas/<accion>.schema.ts`.
2. Exporta un `HttpRequestSchema` con `params` y `query`. En POST y PUT añade `body`. En DELETE añade `body` solo si la ruta lo lee.
3. En `server.ts`, registra la ruta con `validateRequest(schema)` antes del handler.
4. El handler tipa la petición y pasa el valor al `*.service.ts`.
