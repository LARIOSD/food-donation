import { describe, expect, it } from 'vitest'
import {
  idempotencyItemSchema,
  orderEventItemSchema,
  orderItemSchema,
  orderUpdateSchema,
} from '../../../src/adapters/schemas/order-items.schema.js'

const now = '2026-01-01T00:00:00.000Z'

function orderItem(overrides: Record<string, unknown> = {}) {
  return {
    PK: 'ORDER#ord_1',
    SK: 'STATE',
    type: 'Order',
    orderId: 'ord_1',
    recipeId: 'r1',
    status: 'queued',
    error: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('order item schemas', () => {
  it('acepta una orden, su actualización y un evento determinista', () => {
    expect(orderItemSchema.validate(orderItem(), { abortEarly: false }).error).toBeUndefined()
    expect(orderUpdateSchema.validate({
      status: 'preparing',
      error: null,
      updatedAt: now,
    }, { abortEarly: false }).error).toBeUndefined()
    expect(orderEventItemSchema.validate({
      PK: 'ORDER#ord_1',
      SK: 'EVENT#allocated',
      type: 'OrderEvent',
      orderId: 'ord_1',
      at: now,
      eventType: 'allocated',
      data: { items: [{ ingredient: 'tomato', quantity: 1 }] },
    }, { abortEarly: false }).error).toBeUndefined()
    expect(idempotencyItemSchema.validate({
      PK: 'IDEMPOTENCY#key-1',
      SK: 'RESULT',
      type: 'Idempotency',
      idempotencyKey: 'key-1',
      count: 1,
      orderIds: ['ord_1'],
      enqueuedOrderIds: [],
      createdAt: now,
      updatedAt: now,
    }, { abortEarly: false }).error).toBeUndefined()
  })

  it('exige createdAt ISO en la orden', () => {
    expect(orderItemSchema.validate(orderItem({ createdAt: now })).error).toBeUndefined()
    const withoutCreatedAt = { ...orderItem() }
    delete withoutCreatedAt.createdAt
    expect(orderItemSchema.validate(withoutCreatedAt).error).toBeDefined()
    expect(orderItemSchema.validate(orderItem({ createdAt: 'ayer' })).error).toBeDefined()
  })

  it('rechaza un status desconocido y una cantidad que no es entera', () => {
    expect(orderItemSchema.validate(orderItem({ status: 'cooked' })).error).toBeDefined()
    expect(orderEventItemSchema.validate({
      PK: 'ORDER#ord_1',
      SK: 'EVENT#allocated',
      type: 'OrderEvent',
      orderId: 'ord_1',
      at: now,
      eventType: 'allocated',
      data: { items: [{ ingredient: 'tomato', quantity: 1.5 }] },
    }).error).toBeDefined()
  })
})
