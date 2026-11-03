import type { AnalyticsOrder } from '../domain/analytics.js'
import type { IngredientName, Order, OrderEventType, OrderStatus, Recipe } from '../domain/types.js'

export type IdempotencyRecord = {
  count: number
  orderIds: readonly string[]
  enqueuedOrderIds: readonly string[]
}

export type OrderWindow = {
  orders: AnalyticsOrder[]
  complete: boolean
}

export type OrderListWindow = {
  orders: Order[]
  complete: boolean
}

export interface OrdersRepo {
  save(order: Order): Promise<void>
  getAll(): Promise<Order[]>
  listOrders(limit: number): Promise<OrderListWindow>
  getById(id: string): Promise<Order | undefined>
  queryCreatedBetween(from: string, to: string, limit: number): Promise<OrderWindow>
  update(order: Order, expectedStatus: OrderStatus): Promise<boolean>
  getIdempotency(key: string): Promise<IdempotencyRecord | undefined>
  claimIdempotency(key: string, count: number): Promise<IdempotencyRecord | null>
  saveIdempotency(key: string, record: IdempotencyRecord): Promise<void>
}

export type OrderEventData = {
  items?: Recipe['items']
  ingredient?: IngredientName
  quantityBought?: number
  error?: string
  reason?: string
}

export type OrderEvent = {
  orderId: string
  at: string
  type: OrderEventType
  data?: OrderEventData
}

export interface OrderEventsRepo {
  append(event: OrderEvent): Promise<boolean>
  getByOrderId(orderId: string): Promise<OrderEvent[]>
}
