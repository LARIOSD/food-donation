import type { OrderEvent } from '../ports/OrdersRepo.js'
import { ValidationError } from '../errors.js'

export const ORDER_PK_PREFIX = 'ORDER#'
export const IDEMPOTENCY_PK_PREFIX = 'IDEMPOTENCY#'
export const EVENT_SK_PREFIX = 'EVENT#'
export const ORDER_STATE_SK = 'STATE'
export const IDEMPOTENCY_SK = 'RESULT'
export const ORDER_ITEM_TYPE = 'Order'
export const ORDER_EVENT_ITEM_TYPE = 'OrderEvent'
export const IDEMPOTENCY_ITEM_TYPE = 'Idempotency'
export const ORDERS_TYPE_CREATED_AT_INDEX = 'type-createdAt-index'

export const ORDER_PK_PATTERN = new RegExp(`^${ORDER_PK_PREFIX}.+`)
export const IDEMPOTENCY_PK_PATTERN = new RegExp(`^${IDEMPOTENCY_PK_PREFIX}.+`)
export const EVENT_SK_PATTERN = new RegExp(`^${EVENT_SK_PREFIX}.+`)

export function orderKey(id: string): string {
  return `${ORDER_PK_PREFIX}${id}`
}

export function idempotencyKey(key: string): string {
  return `${IDEMPOTENCY_PK_PREFIX}${key}`
}

export function deterministicEventSk(event: OrderEvent): string {
  if (event.type === 'purchased') {
    const ingredient = event.data?.ingredient
    if (!ingredient) {
      throw new ValidationError('Evento purchased sin ingredient', { orderId: event.orderId })
    }
    return `${EVENT_SK_PREFIX}purchased#${ingredient}`
  }
  return `${EVENT_SK_PREFIX}${event.type}`
}
