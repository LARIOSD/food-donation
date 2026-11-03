import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { InMemoryOrders } from '../../src/adapters/InMemoryOrders.js'
import { runAnalyticsInsights } from '../../src/application/analytics-insights.service.js'
import { RECIPES } from '../../src/domain/recipes.js'
import { ORDER_STATUS } from '../../src/domain/types.js'
import type {
  AssistantCompletion,
  AssistantMessage,
  AssistantPort,
  AssistantToolDeclaration,
} from '../../src/ports/AssistantPort.js'
import type { PantryPort } from '../../src/ports/PantryPort.js'

function pantry(): PantryPort {
  return {
    async allocate() {
      return { ok: true, allocated: [], purchases: [] }
    },
    async getInventory() {
      return { tomato: 2, rice: 2 }
    },
    async getPurchases() {
      return []
    },
    async getPurchasesBetween() {
      return []
    },
  }
}

describe('runAnalyticsInsights', () => {
  it('descarta lecturas con cifras que no coinciden con los hechos', async () => {
    const store = new InMemoryOrders()
    await store.save({
      id: 'ord_1',
      recipeId: 'r1',
      status: ORDER_STATUS.delivered,
      createdAt: '2024-01-02T10:00:00.000Z',
    })
    const assistant: AssistantPort = {
      async complete(_messages: AssistantMessage[], tools: AssistantToolDeclaration[]): Promise<AssistantCompletion> {
        expect(tools).toEqual([])
        return {
          kind: 'text',
          text: JSON.stringify({
            insights: [{
              observation: 'Los pedidos aumentaron.',
              context: 'Comparación inventada.',
              recommendation: 'Revisar la demanda.',
              evidence: {
                period: '2024-01-02',
                metric: 'orders',
                current: 50,
                previous: 10,
                absolute: 40,
                percent: 400,
              },
            }],
          }),
        }
      },
    }

    const reply = await runAnalyticsInsights({
      from: '2024-01-02T00:00:00.000Z',
      to: '2024-01-02T23:59:59.999Z',
      orders: store,
      pantry: pantry(),
      assistant,
      recipes: RECIPES,
    })
    expect(reply.available).toBe(true)
    expect(reply.insights).toEqual([])
    expect(reply.facts.totals?.orders).toBe(1)
  })

  it('conserva un insight respaldado por los hechos', async () => {
    const store = new InMemoryOrders()
    await store.save({
      id: 'ord_1',
      recipeId: 'r1',
      status: ORDER_STATUS.delivered,
      createdAt: '2024-01-02T10:00:00.000Z',
    })
    await store.save({
      id: 'ord_0',
      recipeId: 'r1',
      status: ORDER_STATUS.delivered,
      createdAt: '2024-01-01T10:00:00.000Z',
    })
    const assistant: AssistantPort = {
      async complete(): Promise<AssistantCompletion> {
        return {
          kind: 'text',
          text: JSON.stringify({
            insights: [{
              observation: 'Hubo un pedido en el período.',
              context: 'Coincide con el total calculado.',
              recommendation: 'Seguir observando la demanda.',
              evidence: {
                period: '2024-01-02',
                metric: 'orders',
                current: 1,
                previous: 1,
                absolute: 0,
                percent: 0,
              },
            }],
          }),
        }
      },
    }

    const reply = await runAnalyticsInsights({
      from: '2024-01-02T00:00:00.000Z',
      to: '2024-01-02T23:59:59.999Z',
      orders: store,
      pantry: pantry(),
      assistant,
      recipes: RECIPES,
    })
    expect(reply.insights).toHaveLength(1)
    expect(reply.insights[0]?.evidence.current).toBe(1)
  })
})
