import { describe, expect, it } from 'vitest'
import {
  acceptInsight,
  buildAnalyticsFacts,
  buildComparisons,
  buildSituations,
  chooseGranularity,
  periodTotals,
  previousRange,
  type AnalyticsOrder,
  type IngredientMetric,
} from '../../src/domain/analytics.js'
import { RECIPES } from '../../src/domain/recipes.js'
import { ORDER_STATUS } from '../../src/domain/types.js'

describe('analytics domain', () => {
  it('elige hora en rangos cortos y día en rangos largos', () => {
    expect(chooseGranularity('2024-01-01T00:00:00.000Z', '2024-01-01T12:00:00.000Z')).toBe('hour')
    expect(chooseGranularity('2024-01-01T00:00:00.000Z', '2024-01-10T00:00:00.000Z')).toBe('day')
  })

  it('calcula el período anterior de la misma duración', () => {
    expect(previousRange('2024-01-08T00:00:00.000Z', '2024-01-15T00:00:00.000Z')).toEqual({
      previousFrom: '2024-01-01T00:00:00.000Z',
      previousTo: '2024-01-07T23:59:59.999Z',
    })
  })

  it('cuenta consumo solo en pedidos servidos', () => {
    const orders: AnalyticsOrder[] = [
      {
        id: 'ord_1',
        recipeId: 'r1',
        status: ORDER_STATUS.delivered,
        createdAt: '2024-01-02T10:00:00.000Z',
        updatedAt: '2024-01-02T10:00:05.000Z',
      },
      {
        id: 'ord_2',
        recipeId: 'r1',
        status: ORDER_STATUS.failed,
        error: 'Falta: tomato',
        createdAt: '2024-01-02T11:00:00.000Z',
      },
    ]
    const facts = buildAnalyticsFacts({
      from: '2024-01-02T00:00:00.000Z',
      to: '2024-01-02T23:59:59.999Z',
      currentOrders: orders,
      previousOrders: [],
      currentPurchases: [],
      previousPurchases: [],
      inventory: { tomato: 0 },
      recipes: RECIPES,
      currentComplete: true,
      previousComplete: true,
    })
    const tomato = facts.ingredients.find((row) => row.ingredient === 'tomato')
    expect(tomato?.consumed).toBe(1)
    expect(tomato?.failedOrders).toBe(1)
    expect(facts.totals?.delivered).toBe(1)
    expect(facts.totals?.failed).toBe(1)
  })

  it('omite porcentaje cuando el valor anterior es cero', () => {
    const comparisons = buildComparisons(
      {
        orders: 5,
        queued: 0,
        preparing: 0,
        delivered: 5,
        failed: 0,
        pending: 0,
        purchaseCount: 0,
        quantityBought: 0,
        avgCycleMs: null,
        measuredCycles: 0,
      },
      {
        orders: 0,
        queued: 0,
        preparing: 0,
        delivered: 0,
        failed: 0,
        pending: 0,
        purchaseCount: 0,
        quantityBought: 0,
        avgCycleMs: null,
        measuredCycles: 0,
      },
    )
    expect(comparisons.find((row) => row.metric === 'orders')).toEqual({
      metric: 'orders',
      current: 5,
      previous: 0,
      absolute: 5,
      percent: null,
    })
  })

  it('marca crítico cuando hay fallos y stock cero', () => {
    const ingredients: IngredientMetric[] = [{
      ingredient: 'chicken',
      consumed: 0,
      deliveredPlates: 0,
      purchaseCount: 0,
      quantityBought: 0,
      partialPurchases: 0,
      failedOrders: 2,
      stockNow: 0,
    }]
    const situations = buildSituations(
      ingredients,
      periodTotals([], []),
      periodTotals([], []),
    )
    expect(situations.some((row) => row.level === 'critical' && row.ingredient === 'chicken')).toBe(true)
  })

  it('agrupa reposiciones frecuentes cuando hay más de tres', () => {
    const ingredients: IngredientMetric[] = [
      'chicken', 'lemon', 'meat', 'onion',
    ].map((ingredient) => ({
      ingredient: ingredient as IngredientMetric['ingredient'],
      consumed: 4,
      deliveredPlates: 4,
      purchaseCount: 3,
      quantityBought: 3,
      partialPurchases: 0,
      failedOrders: 0,
      stockNow: 1,
    }))
    const situations = buildSituations(
      ingredients,
      periodTotals([], []),
      periodTotals([], []),
    )
    const group = situations.find((row) => row.code === 'frequent-restock-group')
    expect(group).toBeDefined()
    expect(group?.message).toContain('4 ingredientes')
    expect(situations.filter((row) => row.code === 'frequent-restock')).toHaveLength(0)
  })

  it('lista reposiciones una a una cuando son tres o menos', () => {
    const ingredients: IngredientMetric[] = [
      'chicken', 'lemon',
    ].map((ingredient) => ({
      ingredient: ingredient as IngredientMetric['ingredient'],
      consumed: 4,
      deliveredPlates: 4,
      purchaseCount: 3,
      quantityBought: 3,
      partialPurchases: 0,
      failedOrders: 0,
      stockNow: 1,
    }))
    const situations = buildSituations(
      ingredients,
      periodTotals([], []),
      periodTotals([], []),
    )
    expect(situations.filter((row) => row.code === 'frequent-restock')).toHaveLength(2)
    expect(situations.some((row) => row.code === 'frequent-restock-group')).toBe(false)
  })

  it('rechaza un insight con cifra inventada', () => {
    const facts = buildAnalyticsFacts({
      from: '2024-01-02T00:00:00.000Z',
      to: '2024-01-02T23:59:59.999Z',
      currentOrders: [{
        id: 'ord_1',
        recipeId: 'r1',
        status: ORDER_STATUS.delivered,
        createdAt: '2024-01-02T10:00:00.000Z',
        updatedAt: '2024-01-02T10:00:03.000Z',
      }],
      previousOrders: [],
      currentPurchases: [],
      previousPurchases: [],
      inventory: {},
      recipes: RECIPES,
      currentComplete: true,
      previousComplete: true,
    })
    expect(acceptInsight({
      observation: 'Los pedidos aumentaron 30%.',
      context: 'Comparación semanal.',
      recommendation: 'Revisar la demanda.',
      evidence: {
        period: '2024-01-02',
        metric: 'orders',
        current: 99,
        previous: 0,
        absolute: 99,
        percent: 30,
      },
    }, facts)).toBe(false)
  })

  it('deja vacíos los totales cuando el rango está incompleto', () => {
    const facts = buildAnalyticsFacts({
      from: '2024-01-01T00:00:00.000Z',
      to: '2024-01-02T00:00:00.000Z',
      currentOrders: [],
      previousOrders: [],
      currentPurchases: [],
      previousPurchases: [],
      inventory: {},
      recipes: RECIPES,
      currentComplete: false,
      previousComplete: true,
    })
    expect(facts.complete).toBe(false)
    expect(facts.totals).toBeNull()
    expect(facts.buckets).toEqual([])
  })
})
