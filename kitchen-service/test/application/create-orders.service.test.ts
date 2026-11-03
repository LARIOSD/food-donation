import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { InMemoryOrders } from '../../src/adapters/InMemoryOrders.js'
import { IDEMPOTENCY_COUNT_MISMATCH } from '../../src/domain/messages.js'
import { RECIPES } from '../../src/domain/recipes.js'
import { ConflictError } from '../../src/errors.js'
import type { QueuePort } from '../../src/ports/QueuePort.js'
import { createOrders } from '../../src/application/create-orders.service.js'

describe('createOrders', () => {
  it('sortea entre las 6 recetas y deja el motivo en el evento queued', async () => {
    const store = new InMemoryOrders()
    const picks = [0, 0.5]
    const queue: QueuePort = {
      async enqueuePrepare() {
        return
      },
    }

    const created = await createOrders({
      count: 2,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
      random: () => picks.shift() ?? 0,
    })

    expect(created).toHaveLength(2)
    expect(created[0]?.recipeId).toBe('r1')
    expect(created[1]?.recipeId).toBe('r4')
    const firstEvents = await store.getByOrderId(created[0]!.id)
    expect(firstEvents[0]).toMatchObject({ type: 'queued', data: { reason: 'Al azar: Tomato Rice' } })
    const secondEvents = await store.getByOrderId(created[1]!.id)
    expect(secondEvents[0]).toMatchObject({ type: 'queued', data: { reason: 'Al azar: Lettuce Onion Salad' } })
  })

  it('deja la orden en queued si el envío a la cola falla', async () => {
    const store = new InMemoryOrders()
    const queue: QueuePort = {
      async enqueuePrepare() {
        throw new Error('SQS down')
      },
    }

    await expect(createOrders({
      count: 1,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
    })).rejects.toThrow('SQS down')

    const orders = await store.getAll()
    expect(orders).toHaveLength(1)
    expect(orders[0]).toMatchObject({ status: 'queued' })
    const events = await store.getByOrderId(orders[0]!.id)
    expect(events.some((event) => event.type === 'failed')).toBe(false)
  })

  it('repite el mismo resultado con la misma Idempotency-Key', async () => {
    const store = new InMemoryOrders()
    let enqueues = 0
    const queue: QueuePort = {
      async enqueuePrepare() {
        enqueues += 1
      },
    }

    const first = await createOrders({
      count: 1,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
      idempotencyKey: 'batch-1',
      random: () => 0,
    })
    const second = await createOrders({
      count: 1,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
      idempotencyKey: 'batch-1',
      random: () => 0.9,
    })

    expect(second).toEqual(first)
    expect(enqueues).toBe(1)
    expect(await store.getAll()).toHaveLength(1)
  })

  it('reutiliza el id si el lote se corta antes de terminar', async () => {
    const store = new InMemoryOrders()
    let attempts = 0
    const queue: QueuePort = {
      async enqueuePrepare() {
        attempts += 1
        if (attempts === 1) throw new Error('SQS down')
      },
    }

    await expect(createOrders({
      count: 2,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
      idempotencyKey: 'mid-batch',
      random: () => 0,
    })).rejects.toThrow('SQS down')

    const partial = await store.getAll()
    expect(partial).toHaveLength(1)
    const firstId = partial[0]?.id
    expect(firstId).toBeTruthy()

    const created = await createOrders({
      count: 2,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
      idempotencyKey: 'mid-batch',
      random: () => 0.5,
    })

    const ids = (await store.getAll()).map((order) => order.id)
    expect(ids.filter((id) => id === firstId)).toHaveLength(1)
    expect(created.map((order) => order.id)).toContain(firstId)
    expect(ids).toHaveLength(2)
  })

  it('rechaza la misma llave con otro count', async () => {
    const store = new InMemoryOrders()
    const queue: QueuePort = {
      async enqueuePrepare() {
        return
      },
    }

    await createOrders({
      count: 1,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
      idempotencyKey: 'batch-count',
      random: () => 0,
    })

    await expect(createOrders({
      count: 2,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
      idempotencyKey: 'batch-count',
      random: () => 0,
    })).rejects.toBeInstanceOf(ConflictError)

    await expect(createOrders({
      count: 2,
      recipes: RECIPES,
      orders: store,
      events: store,
      queue,
      idempotencyKey: 'batch-count',
      random: () => 0,
    })).rejects.toThrow(IDEMPOTENCY_COUNT_MISMATCH)

    expect(await store.getAll()).toHaveLength(1)
  })
})
