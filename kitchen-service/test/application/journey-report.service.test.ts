import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { InMemoryOrders } from '../../src/adapters/InMemoryOrders.js'
import { runJourneyReport } from '../../src/application/journey-report.service.js'
import { RECIPES } from '../../src/domain/recipes.js'
import { ORDER_STATUS } from '../../src/domain/types.js'
import type {
  AssistantCompletion,
  AssistantMessage,
  AssistantPort,
  AssistantToolDeclaration,
} from '../../src/ports/AssistantPort.js'
import type { PantryPort } from '../../src/ports/PantryPort.js'

describe('runJourneyReport', () => {
  it('pasa al modelo el cruce de fallos, compras y el asesor de lote', async () => {
    const store = new InMemoryOrders()
    await store.save({ id: 'ord_1', recipeId: 'r2', status: ORDER_STATUS.failed, error: 'Falta: chicken' })
    await store.save({ id: 'ord_2', recipeId: 'r1', status: ORDER_STATUS.delivered })

    let seenPrompt = ''
    const assistant: AssistantPort = {
      async complete(messages: AssistantMessage[], _tools: AssistantToolDeclaration[]): Promise<AssistantCompletion> {
        seenPrompt = messages[0]?.text ?? ''
        return { kind: 'text', text: 'Hubo fallos por chicken aunque también se compró.' }
      },
    }
    const pantry: PantryPort = {
      async allocate() {
        return { ok: true, allocated: [], purchases: [] }
      },
      async getInventory() {
        return { tomato: 5, lemon: 5, potato: 5, rice: 5, ketchup: 5, lettuce: 5, onion: 5, cheese: 5, meat: 5, chicken: 0 }
      },
      async getPurchases() {
        return [{ ingredient: 'chicken', quantity: 1, quantityBought: 2, at: '2026-01-01T00:00:00.000Z' }]
      },
      async getPurchasesBetween() {
        return []
      },
    }

    const reply = await runJourneyReport({ orders: store, pantry, assistant, recipes: RECIPES })
    expect(reply.available).toBe(true)
    expect(reply.text).toContain('chicken')
    expect(seenPrompt).toContain('"overlap"')
    expect(seenPrompt).toContain('"ingredient":"chicken"')
    expect(seenPrompt).toContain('"batchAdvice"')
    expect(seenPrompt).toContain('"marketDenied"')
  })

  it('no llama al modelo si aún no hay platos terminados', async () => {
    const store = new InMemoryOrders()
    let called = false
    const assistant: AssistantPort = {
      async complete(): Promise<AssistantCompletion> {
        called = true
        return { kind: 'text', text: 'no' }
      },
    }
    const pantry: PantryPort = {
      async allocate() {
        return { ok: true, allocated: [], purchases: [] }
      },
      async getInventory() {
        return {}
      },
      async getPurchases() {
        return []
      },
      async getPurchasesBetween() {
        return []
      },
    }

    const reply = await runJourneyReport({ orders: store, pantry, assistant, recipes: RECIPES })
    expect(called).toBe(false)
    expect(reply.text).toBe('Aún no sale ningún plato.')
  })
})
