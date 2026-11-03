import { describe, expect, it } from 'vitest'
import { DomainError } from '../../src/errors.js'
import { NO_RECIPES } from '../../src/domain/messages.js'
import { RECIPES } from '../../src/domain/recipes.js'
import { PREVIEW_DRAWS, previewBatch } from '../../src/domain/previewBatch.js'
import { INGREDIENTS } from '../../src/domain/types.js'

describe('previewBatch', () => {
  it('falla sin recetas', () => {
    expect(() => previewBatch({ recipes: [], inventory: {}, count: 1 })).toThrow(DomainError)
    expect(() => previewBatch({ recipes: [], inventory: {}, count: 1 })).toThrow(NO_RECIPES)
  })

  it('con stock holgado cubre todos los sorteos', () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 100]))
    const result = previewBatch({
      recipes: RECIPES,
      inventory,
      count: 5,
      random: () => 0,
    })
    expect(result.draws).toBe(PREVIEW_DRAWS)
    expect(result.coveredDraws).toBe(PREVIEW_DRAWS)
    expect(result.saferCount).toBe(5)
    expect(result.bestEffort).toEqual({ count: 5, coveredDraws: PREVIEW_DRAWS })
    expect(result.bottleneck).toBeNull()
    expect(result.fitting).toHaveLength(RECIPES.length)
    expect(result.short).toHaveLength(0)
  })

  it('con un ingrediente justo marca cuello de botella y cantidad holgada', () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 5]))
    inventory.chicken = 0
    inventory.rice = 0
    const result = previewBatch({
      recipes: RECIPES,
      inventory,
      count: 3,
      random: () => 0,
    })
    expect(result.fitting.some((recipe) => recipe.id === 'r1')).toBe(false)
    expect(result.short.some((recipe) => recipe.id === 'r1')).toBe(true)
    expect(result.coveredDraws).toBeLessThan(PREVIEW_DRAWS)
    expect(result.saferCount).toBeLessThanOrEqual(3)
    expect(result.bottleneck).not.toBeNull()
    expect(result.bestEffort.coveredDraws).toBeGreaterThanOrEqual(result.coveredDraws)
  })

  it('atribuye el cuello al ingrediente con mayor déficit por sorteo', () => {
    const inventory = Object.fromEntries(INGREDIENTS.map((name) => [name, 10]))
    inventory.chicken = 0
    inventory.onion = 9
    const result = previewBatch({
      recipes: [
        {
          id: 'heavy-chicken',
          name: 'Heavy Chicken',
          items: [{ ingredient: 'chicken', quantity: 5 }],
        },
        {
          id: 'light-onion',
          name: 'Light Onion',
          items: [{ ingredient: 'onion', quantity: 1 }],
        },
      ],
      inventory,
      count: 2,
      random: () => 0,
    })
    expect(result.bottleneck).toEqual({ ingredient: 'chicken', drawsOver: PREVIEW_DRAWS })
  })
})
