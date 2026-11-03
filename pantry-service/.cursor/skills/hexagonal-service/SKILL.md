---
name: hexagonal-service
description: Adds a port, an outbound adapter, and an application service without Express or AWS SDK in the domain. Use when adding a backend flow to this service.
---

# Servicio hexagonal

Lee `.cursor/rules/architecture/ports-and-adapters.mdc` antes de editar.

## Pasos

1. Define el puerto como interfaz. El servicio depende de esa interfaz.
2. Implementa el puerto en `src/adapters`. Ahí queda el SDK o Axios.
3. Escribe la regla de negocio en `src/application/<nombre>.service.ts`.
4. Recibe los puertos por argumento. No llames al contenedor dentro del servicio.
5. La ruta registra `validateRequest` según el verbo. El handler llama al servicio y mapea estado HTTP.
6. Si el flujo entra por Lambda (no solo HTTP de `server.ts`), el cuerpo va en `presentation/<canal>/handler.ts` (o el módulo del canal) y la raíz solo reexporta. El SDK del canal queda en `adapters/`.
