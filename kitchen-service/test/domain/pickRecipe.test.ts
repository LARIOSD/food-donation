import { describe, expect, it } from 'vitest'
import { DomainError } from '../../src/errors.js'
import { NO_RECIPES } from '../../src/domain/messages.js'
import { RECIPES } from '../../src/domain/recipes.js'
import { pickRecipe, recentlyFailedIngredients } from '../../src/domain/pickRecipe.js'

describe('pickRecipe', () => {
  it('falla con DomainError si no hay recetas', () => {
    expect(() => pickRecipe([], {}, [])).toThrow(DomainError)
    expect(() => pickRecipe([], {}, [])).toThrow(NO_RECIPES)
  })

  it('con tomate y arroz, y sin pollo, elige Tomato Rice', () => {
    const inventory = {
      tomato: 2,
      rice: 2,
      lemon: 1,
      chicken: 0,
      potato: 0,
      ketchup: 0,
      lettuce: 0,
      onion: 0,
      cheese: 0,
      meat: 0,
    }

    const { recipe } = pickRecipe(RECIPES, inventory, ['chicken'])

    expect(recipe.name).toBe('Tomato Rice')
    expect(recipe.id).toBe('r1')
  })

  it('entre varias que caben, evita dejar en cero un compartido', () => {
    const inventory = {
      tomato: 0,
      rice: 1,
      lemon: 1,
      chicken: 1,
      potato: 0,
      ketchup: 0,
      lettuce: 0,
      onion: 1,
      cheese: 0,
      meat: 0,
    }
    const recipes = RECIPES.filter((recipe) => recipe.id === 'r2' || recipe.id === 'r6')

    const { recipe } = pickRecipe(recipes, inventory, [])

    expect(recipe.id).toBe('r2')
  })
})

describe('recentlyFailedIngredients', () => {
  it('lee los ingredientes del fallo más reciente', () => {
    const names = recentlyFailedIngredients([
      { id: 'a', recipeId: 'r1', status: 'failed', error: 'Falta: tomato', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'b', recipeId: 'r2', status: 'failed', error: 'Falta: chicken', createdAt: '2026-01-02T00:00:00.000Z' },
    ])
    expect(names).toEqual(['chicken'])
  })
})
