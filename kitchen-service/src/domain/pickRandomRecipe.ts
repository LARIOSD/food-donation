import type { Recipe } from './types.js'

export function pickRandomRecipe(recipes: Recipe[], random: () => number = Math.random): Recipe {
  const index = Math.min(recipes.length - 1, Math.floor(random() * recipes.length))
  return recipes[index]!
}
