import { randomUUID } from 'node:crypto'
import { NO_RECIPES } from '../domain/messages.js'
import { pickRandomRecipe } from '../domain/pickRandomRecipe.js'
import { ORDER_EVENT, ORDER_STATUS, type Order, type Recipe } from '../domain/types.js'
import { DomainError } from '../errors.js'
import type { IdempotencyRecord, OrderEventsRepo, OrdersRepo } from '../ports/OrdersRepo.js'
import type { QueuePort } from '../ports/QueuePort.js'

export async function createOrders(input: {
  count: number
  recipes: Recipe[]
  orders: OrdersRepo
  events: OrderEventsRepo
  queue: QueuePort
  idempotencyKey?: string
  random?: () => number
}): Promise<Order[]> {
  if (input.recipes.length === 0) throw new DomainError(NO_RECIPES)

  const enqueued = new Set<string>()
  const created: Order[] = []

  if (input.idempotencyKey) {
    const claimed = await input.orders.claimIdempotency(input.idempotencyKey, input.count)
    if (claimed) {
      for (const orderId of claimed.orderIds) {
        const order = await input.orders.getById(orderId)
        if (order) created.push(order)
      }
      for (const orderId of claimed.enqueuedOrderIds) enqueued.add(orderId)
    }
  }

  for (const order of created) {
    await enqueueIfNeeded(input, created, enqueued, order)
  }

  while (created.length < input.count) {
    const recipe = pickRandomRecipe(input.recipes, input.random)
    const at = new Date().toISOString()
    const order: Order = {
      id: `ord_${randomUUID()}`,
      recipeId: recipe.id,
      status: ORDER_STATUS.queued,
      createdAt: at,
    }
    await input.orders.save(order)
    await input.events.append({
      orderId: order.id,
      at,
      type: ORDER_EVENT.queued,
      data: { reason: `Al azar: ${recipe.name}` },
    })
    created.push(order)
    await enqueueIfNeeded(input, created, enqueued, order)
  }

  return created
}

async function enqueueIfNeeded(
  input: {
    count: number
    orders: OrdersRepo
    events: OrderEventsRepo
    queue: QueuePort
    idempotencyKey?: string
  },
  created: Order[],
  enqueued: Set<string>,
  order: Order,
): Promise<void> {
  if (enqueued.has(order.id) || order.status !== ORDER_STATUS.queued) return
  if (input.idempotencyKey) {
    await input.orders.saveIdempotency(input.idempotencyKey, snapshot(input.count, created, enqueued))
  }
  await input.queue.enqueuePrepare(order.id)
  enqueued.add(order.id)
  if (input.idempotencyKey) {
    await input.orders.saveIdempotency(input.idempotencyKey, snapshot(input.count, created, enqueued))
  }
}

function snapshot(count: number, created: readonly Order[], enqueued: ReadonlySet<string>): IdempotencyRecord {
  return {
    count,
    orderIds: created.map((order) => order.id),
    enqueuedOrderIds: [...enqueued],
  }
}
