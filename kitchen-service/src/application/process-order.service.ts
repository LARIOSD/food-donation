import { orderEventId, ORDER_DETAIL_TYPE } from '../domain/kitchenEvents.js'
import { missingIngredients, RECIPE_NOT_FOUND } from '../domain/messages.js'
import { createStateFor } from '../domain/OrderState.js'
import { ORDER_EVENT, ORDER_STATUS, type Order, type OrderEventType, type OrderStatus, type Recipe } from '../domain/types.js'
import { IntegrationError } from '../errors.js'
import type { KitchenEventPort } from '../ports/KitchenEventPort.js'
import type { OrderEvent, OrderEventsRepo, OrdersRepo } from '../ports/OrdersRepo.js'
import type { AllocateResponse, PantryPort } from '../ports/PantryPort.js'

const PREPARE_HOLD_MS = 1500

const PUBLISHED_TYPES = new Set<string>([
  ORDER_EVENT.preparing,
  ORDER_EVENT.allocated,
  ORDER_EVENT.purchased,
  ORDER_EVENT.delivered,
  ORDER_EVENT.failed,
])

export async function processOrder(input: {
  orderId: string
  orders: OrdersRepo
  events: OrderEventsRepo
  pantry: PantryPort
  recipes: Recipe[]
  holdMs?: number
  publisher?: KitchenEventPort
}): Promise<void> {
  const order = await input.orders.getById(input.orderId)
  if (!order) {
    throw new IntegrationError('Orden no encontrada para procesar', { orderId: input.orderId })
  }
  if (order.status === ORDER_STATUS.delivered || order.status === ORDER_STATUS.failed) return

  const recipe = input.recipes.find((item) => item.id === order.recipeId)
  if (!recipe) {
    await fail(input, order, order.status, RECIPE_NOT_FOUND)
    return
  }

  const knownEvents = await input.events.getByOrderId(order.id)
  const hasAllocated = knownEvents.some((event) => event.type === ORDER_EVENT.allocated)
  const pauseMs = input.holdMs ?? PREPARE_HOLD_MS

  let preparing = order
  let allocation: AllocateResponse | undefined

  if (!hasAllocated) {
    allocation = await input.pantry.allocate(order.id, recipe.items)
    if (!allocation.ok) {
      await fail(input, order, order.status, missingIngredients(allocation.missing))
      return
    }
  }

  if (order.status === ORDER_STATUS.queued) {
    preparing = createStateFor(order).startPreparing(order)
    const moved = await input.orders.update(preparing, ORDER_STATUS.queued)
    if (!moved) {
      await ensureTerminalOrRetry(input.orders, order.id)
      return
    }
    await record(input, {
      orderId: order.id,
      at: new Date().toISOString(),
      type: ORDER_EVENT.preparing,
    }, preparing.recipeId)
  }

  if (allocation && allocation.ok) {
    await record(input, {
      orderId: preparing.id,
      at: new Date().toISOString(),
      type: ORDER_EVENT.allocated,
      data: { items: allocation.allocated },
    }, preparing.recipeId)
    for (const purchase of allocation.purchases) {
      await record(input, {
        orderId: preparing.id,
        at: purchase.at,
        type: ORDER_EVENT.purchased,
        data: { ingredient: purchase.ingredient, quantityBought: purchase.quantityBought },
      }, preparing.recipeId)
    }
  }

  await hold(pauseMs)

  const delivered = createStateFor(preparing).markDelivered(preparing)
  const updated = await input.orders.update(delivered, ORDER_STATUS.preparing)
  if (!updated) {
    await ensureTerminalOrRetry(input.orders, preparing.id)
    return
  }
  await record(input, {
    orderId: preparing.id,
    at: new Date().toISOString(),
    type: ORDER_EVENT.delivered,
  }, preparing.recipeId)
}

function hold(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function ensureTerminalOrRetry(orders: OrdersRepo, orderId: string): Promise<void> {
  const current = await orders.getById(orderId)
  if (current?.status === ORDER_STATUS.delivered || current?.status === ORDER_STATUS.failed) return
  throw new IntegrationError('La orden no está en un estado terminal; se reintenta', {
    orderId,
    status: current?.status ?? null,
  })
}

async function fail(
  input: { orders: OrdersRepo; events: OrderEventsRepo; publisher?: KitchenEventPort },
  order: Order,
  expectedStatus: OrderStatus,
  reason: string,
): Promise<void> {
  const failed = createStateFor(order).markFailed(order, reason)
  const updated = await input.orders.update(failed, expectedStatus)
  if (!updated) {
    await ensureTerminalOrRetry(input.orders, order.id)
    return
  }
  await record(input, {
    orderId: order.id,
    at: new Date().toISOString(),
    type: ORDER_EVENT.failed,
    data: { error: reason },
  }, order.recipeId)
}

async function record(
  input: { events: OrderEventsRepo; publisher?: KitchenEventPort },
  event: OrderEvent,
  recipeId: string,
): Promise<void> {
  const appended = await input.events.append(event)
  if (!appended) return
  if (!input.publisher || !PUBLISHED_TYPES.has(event.type)) return
  await input.publisher.publish({
    detailType: detailType(event.type),
    detail: detailOf(event, recipeId),
  })
}

function detailType(type: OrderEventType): string {
  if (type === ORDER_EVENT.preparing) return ORDER_DETAIL_TYPE.preparing
  if (type === ORDER_EVENT.allocated) return ORDER_DETAIL_TYPE.allocated
  if (type === ORDER_EVENT.purchased) return ORDER_DETAIL_TYPE.purchased
  if (type === ORDER_EVENT.delivered) return ORDER_DETAIL_TYPE.delivered
  return ORDER_DETAIL_TYPE.failed
}

function detailOf(event: OrderEvent, recipeId: string): Record<string, unknown> {
  const detail: Record<string, unknown> = {
    id: orderEventId(event.orderId, event.type, event.data?.ingredient),
    orderId: event.orderId,
    at: event.at,
    recipeId,
    status: event.type === ORDER_EVENT.allocated || event.type === ORDER_EVENT.purchased
      ? ORDER_STATUS.preparing
      : event.type,
  }
  if (event.data?.items) detail.items = event.data.items
  if (event.data?.ingredient) detail.ingredient = event.data.ingredient
  if (event.data?.quantityBought !== undefined) detail.quantityBought = event.data.quantityBought
  if (event.data?.error) detail.error = event.data.error
  return detail
}
