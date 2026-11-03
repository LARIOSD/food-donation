import { injectable } from 'tsyringe'
import { IDEMPOTENCY_COUNT_MISMATCH } from '../domain/messages.js'
import type { Order } from '../domain/types.js'
import { ConflictError } from '../errors.js'
import type { IdempotencyRecord, OrderEvent, OrderEventsRepo, OrderListWindow, OrderWindow, OrdersRepo } from '../ports/OrdersRepo.js'
import { deterministicEventSk } from './orderKeys.js'

@injectable()
export class InMemoryOrders implements OrdersRepo, OrderEventsRepo {
  private orders: Record<string, Order> = {}
  private updatedAt: Record<string, string> = {}
  private events: Record<string, OrderEvent[]> = {}
  private idempotency: Record<string, IdempotencyRecord> = {}

  async save(order: Order): Promise<void> {
    this.orders[order.id] = order
    this.updatedAt[order.id] = order.createdAt ?? new Date().toISOString()
  }
  async getAll(): Promise<Order[]> { return Object.values(this.orders) }
  async listOrders(limit: number): Promise<OrderListWindow> {
    const orders = Object.values(this.orders)
    return { orders: orders.slice(0, limit), complete: orders.length <= limit }
  }
  async getById(id: string): Promise<Order | undefined> { return this.orders[id] }
  async queryCreatedBetween(from: string, to: string, limit: number): Promise<OrderWindow> {
    const matched = Object.values(this.orders)
      .filter((order) => typeof order.createdAt === 'string' && order.createdAt >= from && order.createdAt <= to)
      .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
    const complete = matched.length <= limit
    return {
      complete,
      orders: matched.slice(0, limit).map((order) => ({
        id: order.id,
        recipeId: order.recipeId,
        status: order.status,
        error: order.error,
        createdAt: order.createdAt as string,
        updatedAt: this.updatedAt[order.id],
      })),
    }
  }
  async update(order: Order, expectedStatus: Order['status']): Promise<boolean> {
    const current = this.orders[order.id]
    if (!current || current.status !== expectedStatus) return false
    this.orders[order.id] = order
    this.updatedAt[order.id] = new Date().toISOString()
    return true
  }

  async getIdempotency(key: string): Promise<IdempotencyRecord | undefined> {
    const record = this.idempotency[key]
    if (!record) return undefined
    return {
      count: record.count,
      orderIds: [...record.orderIds],
      enqueuedOrderIds: [...record.enqueuedOrderIds],
    }
  }

  async claimIdempotency(key: string, count: number): Promise<IdempotencyRecord | null> {
    const existing = this.idempotency[key]
    if (existing) {
      if (existing.count !== count) {
        throw new ConflictError(IDEMPOTENCY_COUNT_MISMATCH, { key, count, existing: existing.count })
      }
      return {
        count: existing.count,
        orderIds: [...existing.orderIds],
        enqueuedOrderIds: [...existing.enqueuedOrderIds],
      }
    }
    this.idempotency[key] = { count, orderIds: [], enqueuedOrderIds: [] }
    return null
  }

  async saveIdempotency(key: string, record: IdempotencyRecord): Promise<void> {
    const existing = this.idempotency[key]
    if (existing && existing.count !== record.count) {
      throw new ConflictError(IDEMPOTENCY_COUNT_MISMATCH, { key, count: record.count, existing: existing.count })
    }
    this.idempotency[key] = {
      count: record.count,
      orderIds: [...record.orderIds],
      enqueuedOrderIds: [...record.enqueuedOrderIds],
    }
  }

  async append(event: OrderEvent): Promise<boolean> {
    const sk = deterministicEventSk(event)
    const existing = this.events[event.orderId] ?? []
    if (existing.some((entry) => deterministicEventSk(entry) === sk)) return false
    this.events[event.orderId] = [...existing, event]
    return true
  }

  async getByOrderId(orderId: string): Promise<OrderEvent[]> { return this.events[orderId] ?? [] }
}
