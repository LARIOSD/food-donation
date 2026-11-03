import { describe, expect, it } from 'vitest'
import {
  assessBatch,
  collectMarketEvidence,
  emptyMarketEvidence,
  PREVIEW_DRAWS,
} from '../../src/domain/batchRisk.js'
import { RECIPES } from '../../src/domain/recipes.js'
import { INGREDIENTS, ORDER_STATUS } from '../../src/domain/types.js'

describe('collectMarketEvidence', () => {
  it('sin fallos ni compras parciales deja la evidencia vacía', () => {
    expect(collectMarketEvidence([], [])).toEqual(emptyMarketEvidence())
  })

  it('marca denegados desde el error de órdenes fallidas', () => {
    const evidence = collectMarketEvidence(
      [
        { id: 'a', recipeId: 'r2', status: ORDER_STATUS.failed, error: 'Falta: chicken' },
        { id: 'b', recipeId: 'r1', status: ORDER_STATUS.delivered },
        { id: 'c', recipeId: 'r6', status: ORDER_STATUS.failed, error: 'Falta: rice, onion' },
      ],
      [],
    )
    expect(evidence.denied).toEqual(['chicken', 'onion', 'rice'])
    expect(evidence.partial).toEqual([])
  })

  it('suma compras donde la plaza entregó menos de lo pedido', () => {
    const evidence = collectMarketEvidence([], [
      { ingredient: 'chicken', quantity: 3, quantityBought: 1 },
      { ingredient: 'chicken', quantity: 2, quantityBought: 2 },
      { ingredient: 'rice', quantity: 4, quantityBought: 1 },
    ])
    expect(evidence.denied).toEqual([])
    expect(evidence.partial).toEqual([
      { ingredient: 'chicken', requests: 3, bought: 1 },
      { ingredient: 'rice', requests: 4, bought: 1 },
    ])
  })
})

describe('assessBatch', () => {
  it('sin evidencia coincide con cobertura solo de stock', () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 100]))
    const result = assessBatch({
      recipes: RECIPES,
      inventory,
      count: 5,
      evidence: emptyMarketEvidence(),
      random: () => 0,
    })
    expect(result.coveredDraws).toBe(PREVIEW_DRAWS)
    expect(result.marketRiskDraws).toBe(0)
    expect(result.marketUnknownDraws).toBe(0)
    expect(result.hasMarketEvidence).toBe(false)
    expect(result.saferCount).toBe(5)
  })

  it('con stock corto y sin evidencia cuenta sorteos de plaza desconocida', () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 0]))
    const result = assessBatch({
      recipes: RECIPES,
      inventory,
      count: 2,
      evidence: emptyMarketEvidence(),
      random: () => 0,
    })
    expect(result.coveredDraws).toBe(0)
    expect(result.marketRiskDraws).toBe(0)
    expect(result.marketUnknownDraws).toBe(PREVIEW_DRAWS)
    expect(result.hasMarketEvidence).toBe(false)
  })

  it('clasifica como riesgo de plaza cuando el faltante ya falló antes', () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 5]))
    inventory.chicken = 0
    const result = assessBatch({
      recipes: [
        {
          id: 'r-chicken',
          name: 'Only Chicken',
          items: [{ ingredient: 'chicken', quantity: 1 }],
        },
      ],
      inventory,
      count: 3,
      evidence: {
        denied: ['chicken'],
        partial: [],
      },
      random: () => 0,
    })
    expect(result.hasMarketEvidence).toBe(true)
    expect(result.marketDenied).toEqual(['chicken'])
    expect(result.coveredDraws).toBe(0)
    expect(result.marketRiskDraws).toBe(PREVIEW_DRAWS)
    expect(result.marketUnknownDraws).toBe(0)
  })

  it('expone compras parciales sin inventar una tasa', () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 100]))
    const result = assessBatch({
      recipes: RECIPES,
      inventory,
      count: 1,
      evidence: {
        denied: [],
        partial: [{ ingredient: 'lemon', requests: 2, bought: 1 }],
      },
      random: () => 0,
    })
    expect(result.marketPartial).toEqual([{ ingredient: 'lemon', requests: 2, bought: 1 }])
    expect(result.hasMarketEvidence).toBe(true)
    expect(result.coveredDraws).toBe(PREVIEW_DRAWS)
  })
})
