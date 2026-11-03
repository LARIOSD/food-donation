import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { InMemoryOrders } from '../../src/adapters/InMemoryOrders.js'
import { RECIPES } from '../../src/domain/recipes.js'
import type { PantryPort } from '../../src/ports/PantryPort.js'
import { processOrder } from '../../src/application/process-order.service.js'

function queuedOrder() {
  return { id: 'ord-1', recipeId: 'r2', status: 'queued' as const }
}

describe('processOrder', () => {
  it('marca la orden fallida desde queued y no publica preparing si falta un ingrediente', async () => {
    const store = new InMemoryOrders()
    await store.save(queuedOrder())
    const pantry: PantryPort = {
      async allocate() {
        return { ok: false, missing: ['chicken'] }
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

    await processOrder({
      orderId: 'ord-1',
      orders: store,
      events: store,
      pantry,
      recipes: RECIPES,
      holdMs: 0,
    })

    expect(await store.getById('ord-1')).toMatchObject({ status: 'failed', error: 'Falta: chicken' })
    const events = await store.getByOrderId('ord-1')
    expect(events.some((event) => event.type === 'preparing')).toBe(false)
    expect(events.some((event) => event.type === 'delivered')).toBe(false)
    expect(events.some((event) => event.type === 'failed')).toBe(true)
  })

  it('sigue en queued mientras la bodega asigna', async () => {
    const store = new InMemoryOrders()
    await store.save(queuedOrder())
    let statusDuringAllocate: string | undefined
    const pantry: PantryPort = {
      async allocate(_orderId, items) {
        statusDuringAllocate = (await store.getById('ord-1'))?.status
        return { ok: true, allocated: items, purchases: [] }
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

    await processOrder({
      orderId: 'ord-1',
      orders: store,
      events: store,
      pantry,
      recipes: RECIPES,
      holdMs: 0,
    })

    expect(statusDuringAllocate).toBe('queued')
    expect((await store.getById('ord-1'))?.status).toBe('delivered')
    const events = await store.getByOrderId('ord-1')
    expect(events.map((event) => event.type)).toEqual(['preparing', 'allocated', 'delivered'])
  })

  it('entrega el plato solo cuando la bodega asigna todos los ingredientes', async () => {
    const store = new InMemoryOrders()
    await store.save(queuedOrder())
    const pantry: PantryPort = {
      async allocate(_orderId, items) {
        return { ok: true, allocated: items, purchases: [] }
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

    await processOrder({
      orderId: 'ord-1',
      orders: store,
      events: store,
      pantry,
      recipes: RECIPES,
      holdMs: 0,
    })

    expect((await store.getById('ord-1'))?.status).toBe('delivered')
  })

  it('no vuelve a llamar a la bodega si la orden ya falló', async () => {
    const store = new InMemoryOrders()
    await store.save({ ...queuedOrder(), status: 'failed', error: 'Falta: chicken' })
    let calls = 0
    const pantry: PantryPort = {
      async allocate() {
        calls += 1
        return { ok: false, missing: ['chicken'] }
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

    await processOrder({
      orderId: 'ord-1',
      orders: store,
      events: store,
      pantry,
      recipes: RECIPES,
      holdMs: 0,
    })

    expect(calls).toBe(0)
  })

  it('sale si la orden ya está delivered', async () => {
    const store = new InMemoryOrders()
    await store.save({ ...queuedOrder(), status: 'delivered' })
    let calls = 0
    const pantry: PantryPort = {
      async allocate() {
        calls += 1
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

    await processOrder({
      orderId: 'ord-1',
      orders: store,
      events: store,
      pantry,
      recipes: RECIPES,
      holdMs: 0,
    })

    expect(calls).toBe(0)
    expect((await store.getById('ord-1'))?.status).toBe('delivered')
  })

  it('no pisa delivered si otro worker ya entregó la orden', async () => {
    const store = new InMemoryOrders()
    await store.save({ ...queuedOrder(), status: 'preparing' })
    const pantry: PantryPort = {
      async allocate(_orderId, items) {
        await store.update({ ...queuedOrder(), status: 'delivered' }, 'preparing')
        return { ok: true, allocated: items, purchases: [] }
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

    await processOrder({
      orderId: 'ord-1',
      orders: store,
      events: store,
      pantry,
      recipes: RECIPES,
      holdMs: 0,
    })

    expect((await store.getById('ord-1'))?.status).toBe('delivered')
    const events = await store.getByOrderId('ord-1')
    expect(events.filter((event) => event.type === 'delivered')).toHaveLength(0)
  })

  it('persiste allocated antes del hold de preparación', async () => {
    const store = new InMemoryOrders()
    await store.save(queuedOrder())
    const pantry: PantryPort = {
      async allocate(_orderId, items) {
        return { ok: true, allocated: items, purchases: [] }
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

    const running = processOrder({
      orderId: 'ord-1',
      orders: store,
      events: store,
      pantry,
      recipes: RECIPES,
      holdMs: 50,
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    const midEvents = await store.getByOrderId('ord-1')
    expect(midEvents.some((event) => event.type === 'allocated')).toBe(true)
    await running
    expect((await store.getById('ord-1'))?.status).toBe('delivered')
  })

  it('no vuelve a llamar a la bodega si ya hay evento allocated', async () => {
    const store = new InMemoryOrders()
    await store.save({ ...queuedOrder(), status: 'preparing' })
    await store.append({
      orderId: 'ord-1',
      at: '2026-01-01T00:00:00.000Z',
      type: 'allocated',
      data: { items: [{ ingredient: 'chicken', quantity: 1 }] },
    })
    let calls = 0
    const pantry: PantryPort = {
      async allocate() {
        calls += 1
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

    await processOrder({
      orderId: 'ord-1',
      orders: store,
      events: store,
      pantry,
      recipes: RECIPES,
      holdMs: 0,
    })

    expect(calls).toBe(0)
    expect((await store.getById('ord-1'))?.status).toBe('delivered')
  })
})
