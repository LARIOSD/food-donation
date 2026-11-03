import { describe, expect, it } from 'vitest'
import { journeyReportFacts } from '../../src/domain/journeyReport.js'
import { ORDER_STATUS, type Order } from '../../src/domain/types.js'

describe('journeyReportFacts', () => {
  it('cruza fallos y compras sin atribuir una compra a una orden', () => {
    const orders: Order[] = [
      { id: 'ord_1', recipeId: 'r1', status: ORDER_STATUS.delivered },
      { id: 'ord_2', recipeId: 'r2', status: ORDER_STATUS.failed, error: 'Falta: chicken' },
      { id: 'ord_3', recipeId: 'r6', status: ORDER_STATUS.failed, error: 'Falta: chicken, rice' },
      { id: 'ord_4', recipeId: 'r3', status: ORDER_STATUS.preparing },
    ]
    const facts = journeyReportFacts(orders, [
      { ingredient: 'chicken', quantityBought: 2 },
      { ingredient: 'tomato', quantityBought: 1 },
    ])

    expect(facts.counts).toEqual({
      queued: 0,
      preparing: 1,
      delivered: 1,
      failed: 2,
    })
    expect(facts.failures).toEqual([
      { ingredient: 'chicken', orders: 2 },
      { ingredient: 'rice', orders: 1 },
    ])
    expect(facts.purchases).toEqual([
      { ingredient: 'chicken', quantityBought: 2 },
      { ingredient: 'tomato', quantityBought: 1 },
    ])
    expect(facts.overlap).toEqual([
      { ingredient: 'chicken', failedOrders: 2, quantityBought: 2 },
    ])
  })
})
