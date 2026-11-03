import { ANALYTICS_ORDER_LIMIT } from '../domain/analytics.js'
import { assessBatch, collectMarketEvidence, previewText } from '../domain/batchRisk.js'
import { ASSISTANT_UNAVAILABLE } from '../domain/messages.js'
import { recipeFits } from '../domain/pickRecipe.js'
import type { Recipe } from '../domain/types.js'
import { logError } from '../errors.js'
import type { AssistantToolDeclaration } from '../ports/AssistantPort.js'
import type { JourneyDocsPort } from '../ports/JourneyDocsPort.js'
import type { OrderEventsRepo, OrdersRepo } from '../ports/OrdersRepo.js'
import type { PantryPort } from '../ports/PantryPort.js'

const ASSISTANT_ORDER_LIMIT = ANALYTICS_ORDER_LIMIT

export type AssistantToolContext = {
  orders: OrdersRepo
  events: OrderEventsRepo
  pantry: PantryPort
  recipes: Recipe[]
  maxOrderCount: number
  docs?: JourneyDocsPort
}

export const ASSISTANT_TOOLS: AssistantToolDeclaration[] = [
  {
    name: 'getJourney',
    description: 'Resumen de la jornada: órdenes actuales y recetas disponibles.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'getOrderEvents',
    description: 'Eventos de una orden, útil para explicar un fallo.',
    parameters: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'Identificador de la orden' },
      },
      required: ['orderId'],
    },
  },
  {
    name: 'getInventory',
    description: 'Inventario actual de la bodega.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'getPurchases',
    description: 'Compras hechas en la plaza durante la jornada.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'getViableRecipes',
    description: 'Recetas que caben ahora con el stock y las que no. La cocina sortea; no hay receta sugerida.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'assessBatch',
    description:
      'Simula el sorteo real de un solo lote por mensaje: cobertura sin plaza, riesgo por ingredientes que ya fallaron, plaza desconocida y compras parciales. Usa esto antes de proposeOrders. No inventa probabilidades.',
    parameters: {
      type: 'object',
      properties: {
        count: { type: 'number', description: 'Cantidad de platos a evaluar en este único lote' },
      },
      required: ['count'],
    },
  },
  {
    name: 'searchJourneyDocs',
    description: 'Busca en el manual de recetas y en las reglas de la jornada. No crea órdenes.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto a buscar en el manual' },
      },
      required: ['query'],
    },
  },
  {
    name: 'proposeOrders',
    description:
      'Propone un solo lote de platos por pregunta. Solo usa un count que salió de assessBatch (saferCount o el count evaluado). No partes el pedido en varios lotes. No crea las órdenes; el gerente confirma en el panel.',
    parameters: {
      type: 'object',
      properties: {
        count: { type: 'number', description: 'Cantidad de platos a pedir en este único lote' },
      },
      required: ['count'],
    },
  },
]

export async function runAssistantTool(
  name: string,
  args: Record<string, unknown>,
  context: AssistantToolContext,
): Promise<unknown> {
  switch (name) {
    case 'getJourney': {
      const listed = await context.orders.listOrders(ASSISTANT_ORDER_LIMIT)
      return {
        orders: listed.orders,
        complete: listed.complete,
        recipes: context.recipes,
      }
    }
    case 'getOrderEvents': {
      const orderId = typeof args.orderId === 'string' ? args.orderId : ''
      return { orderId, events: await context.events.getByOrderId(orderId) }
    }
    case 'getInventory':
      return { inventory: await context.pantry.getInventory() }
    case 'getPurchases':
      return { purchases: await context.pantry.getPurchases() }
    case 'getViableRecipes': {
      const inventory = await context.pantry.getInventory()
      const fitting = context.recipes.filter((recipe) => recipeFits(recipe, inventory))
      const short = context.recipes.filter((recipe) => !recipeFits(recipe, inventory))
      return {
        inventory,
        fitting: fitting.map((recipe) => ({ id: recipe.id, name: recipe.name })),
        short: short.map((recipe) => ({ id: recipe.id, name: recipe.name })),
      }
    }
    case 'assessBatch': {
      const raw = typeof args.count === 'number' ? args.count : Number(args.count)
      const count = Number.isInteger(raw) ? raw : 0
      if (count < 1 || count > context.maxOrderCount) {
        return { error: `count debe ser un entero entre 1 y ${context.maxOrderCount}` }
      }
      const inventory = await context.pantry.getInventory()
      let purchases
      let listed
      try {
        ;[purchases, listed] = await Promise.all([
          context.pantry.getPurchases(),
          context.orders.listOrders(ASSISTANT_ORDER_LIMIT),
        ])
      } catch (error: unknown) {
        logError(error, { tool: 'assessBatch', source: 'history' })
        return { available: false, error: ASSISTANT_UNAVAILABLE }
      }
      const facts = assessBatch({
        recipes: context.recipes,
        inventory,
        count,
        evidence: collectMarketEvidence(listed.orders, purchases),
      })
      return { ...facts, complete: listed.complete, text: previewText(facts) }
    }
    case 'searchJourneyDocs': {
      const query = typeof args.query === 'string' ? args.query : ''
      if (!context.docs) return { unavailable: true, documents: [] }
      try {
        const documents = await context.docs.search(query)
        return { documents }
      } catch (error: unknown) {
        logError(error, { tool: 'searchJourneyDocs' })
        return { unavailable: true, documents: [] }
      }
    }
    case 'proposeOrders': {
      const raw = typeof args.count === 'number' ? args.count : Number(args.count)
      const count = Number.isInteger(raw) ? raw : 0
      if (count < 1 || count > context.maxOrderCount) {
        return { error: `count debe ser un entero entre 1 y ${context.maxOrderCount}` }
      }
      return { count }
    }
    default:
      return { error: `Herramienta desconocida: ${name}` }
  }
}
