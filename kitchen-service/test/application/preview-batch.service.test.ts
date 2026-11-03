import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { InMemoryOrders } from '../../src/adapters/InMemoryOrders.js'
import { runPreviewBatch } from '../../src/application/preview-batch.service.js'
import { RECIPES } from '../../src/domain/recipes.js'
import { PREVIEW_DRAWS } from '../../src/domain/previewBatch.js'
import { INGREDIENTS, ORDER_STATUS } from '../../src/domain/types.js'
import type { PantryPort } from '../../src/ports/PantryPort.js'

describe('runPreviewBatch', () => {
  it('devuelve hechos y texto determinista sin llamar al modelo', async () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 100]))
    const pantry: PantryPort = {
      async allocate() {
        return { ok: true, allocated: [], purchases: [] }
      },
      async getInventory() {
        return inventory
      },
      async getPurchases() {
        return []
      },
      async getPurchasesBetween() {
        return []
      },
    }

    const reply = await runPreviewBatch({
      count: 3,
      recipes: RECIPES,
      pantry,
    })
    expect(reply.count).toBe(3)
    expect(reply.draws).toBe(PREVIEW_DRAWS)
    expect(reply.coveredDraws).toBe(PREVIEW_DRAWS)
    expect(reply.bestEffort.count).toBe(3)
    expect(reply.bestEffort.coveredDraws).toBe(PREVIEW_DRAWS)
    expect(reply.hasMarketEvidence).toBe(false)
    expect(reply.marketRiskDraws).toBe(0)
    expect(reply.text).toContain('Para 3 platos')
    expect(reply.available).toBe(true)
  })

  it('incluye cuello de botella cuando el stock no alcanza', async () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 0]))
    const pantry: PantryPort = {
      async allocate() {
        return { ok: true, allocated: [], purchases: [] }
      },
      async getInventory() {
        return inventory
      },
      async getPurchases() {
        return []
      },
      async getPurchasesBetween() {
        return []
      },
    }

    const reply = await runPreviewBatch({
      count: 18,
      recipes: RECIPES,
      pantry,
    })
    expect(reply.available).toBe(true)
    expect(reply.coveredDraws).toBe(0)
    expect(reply.bottleneck).not.toBeNull()
    expect(reply.marketUnknownDraws).toBe(PREVIEW_DRAWS)
    expect(reply.text).toContain('Para 18 platos, 0 de 100 sorteos')
    expect(reply.text).toMatch(/cuello de botella/i)
    expect(reply.text).toMatch(/sin evidencia/i)
  })

  it('marca riesgo de plaza con fallos previos sin llamar al modelo', async () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 5]))
    inventory.chicken = 0
    const store = new InMemoryOrders()
    await store.save({
      id: 'ord_fail',
      recipeId: 'r2',
      status: ORDER_STATUS.failed,
      error: 'Falta: chicken',
    })
    const pantry: PantryPort = {
      async allocate() {
        return { ok: true, allocated: [], purchases: [] }
      },
      async getInventory() {
        return inventory
      },
      async getPurchases() {
        return [{ ingredient: 'chicken', quantity: 2, quantityBought: 1, at: '2026-01-01T00:00:00.000Z' }]
      },
      async getPurchasesBetween() {
        return []
      },
    }

    const reply = await runPreviewBatch({
      count: 3,
      recipes: [
        {
          id: 'r-chicken',
          name: 'Only Chicken',
          items: [{ ingredient: 'chicken', quantity: 1 }],
        },
      ],
      pantry,
      orders: store,
    })
    expect(reply.available).toBe(true)
    expect(reply.hasMarketEvidence).toBe(true)
    expect(reply.marketDenied).toEqual(['chicken'])
    expect(reply.marketPartial).toEqual([{ ingredient: 'chicken', requests: 2, bought: 1 }])
    expect(reply.marketRiskDraws).toBe(PREVIEW_DRAWS)
    expect(reply.text).toMatch(/chocan|tumbaron/i)
    expect(reply.text).toContain('chicken (1/2)')
  })

  it('falla si el historial de compras no carga', async () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 100]))
    const pantry: PantryPort = {
      async allocate() {
        return { ok: true, allocated: [], purchases: [] }
      },
      async getInventory() {
        return inventory
      },
      async getPurchases() {
        throw new Error('purchases down')
      },
      async getPurchasesBetween() {
        return []
      },
    }

    await expect(runPreviewBatch({
      count: 3,
      recipes: RECIPES,
      pantry,
    })).rejects.toThrow('purchases down')
  })
})
