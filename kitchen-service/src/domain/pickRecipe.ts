import { DomainError } from '../errors.js'
import { NO_RECIPES } from './messages.js'
import { INGREDIENTS, type IngredientName, type Order, type Recipe } from './types.js'

export const SHARED_INGREDIENTS: readonly IngredientName[] = ['chicken', 'rice', 'onion']

export type InventorySnapshot = Record<string, number>

export type PickRecipeResult = {
  recipe: Recipe
  reason: string
}

export function pickRecipe(
  recipes: Recipe[],
  inventory: InventorySnapshot,
  recentlyFailed: readonly IngredientName[],
): PickRecipeResult {
  if (recipes.length === 0) {
    throw new DomainError(NO_RECIPES)
  }

  const failed = new Set(recentlyFailed)
  const fits = recipes.filter((recipe) => recipeFits(recipe, inventory) && !usesFailed(recipe, failed))
  if (fits.length > 0) {
    const recipe = chooseAmong(fits, inventory, (candidate) => sharedZeroCount(candidate, inventory))
    return { recipe, reason: fitReason(recipe, recentlyFailed) }
  }

  const avoidFailed = recipes.filter((recipe) => !usesFailed(recipe, failed))
  if (avoidFailed.length > 0) {
    const recipe = chooseAmong(avoidFailed, inventory, () => 0)
    return { recipe, reason: shortfallReason(recipe, recentlyFailed) }
  }

  const recipe = chooseAmong(recipes, inventory, () => 0)
  return { recipe, reason: clashReason(recipe) }
}

export function recentlyFailedIngredients(orders: Order[]): IngredientName[] {
  const failed = orders
    .filter((order) => order.status === 'failed' && typeof order.error === 'string')
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  const latest = failed[0]
  if (!latest || typeof latest.error !== 'string') return []
  return INGREDIENTS.filter((name) => latest.error!.includes(name))
}

export function recipeFits(recipe: Recipe, inventory: InventorySnapshot): boolean {
  return recipe.items.every((item) => (inventory[item.ingredient] ?? 0) >= item.quantity)
}

export function deductRecipe(inventory: InventorySnapshot, recipe: Recipe): InventorySnapshot {
  const next = { ...inventory }
  for (const item of recipe.items) {
    next[item.ingredient] = (next[item.ingredient] ?? 0) - item.quantity
  }
  return next
}

function usesFailed(recipe: Recipe, failed: Set<IngredientName>): boolean {
  return recipe.items.some((item) => failed.has(item.ingredient))
}

function unitCount(recipe: Recipe): number {
  return recipe.items.reduce((sum, item) => sum + item.quantity, 0)
}

function sharedZeroCount(recipe: Recipe, inventory: InventorySnapshot): number {
  let count = 0
  for (const item of recipe.items) {
    if (!SHARED_INGREDIENTS.includes(item.ingredient)) continue
    if ((inventory[item.ingredient] ?? 0) - item.quantity === 0) count += 1
  }
  return count
}

function chooseAmong(
  candidates: Recipe[],
  inventory: InventorySnapshot,
  score: (recipe: Recipe) => number,
): Recipe {
  let best = candidates[0]!
  let bestScore = score(best)
  let bestUnits = unitCount(best)
  let bestIndex = 0
  for (let index = 1; index < candidates.length; index += 1) {
    const candidate = candidates[index]!
    const nextScore = score(candidate)
    const nextUnits = unitCount(candidate)
    const betterUnits = nextScore === bestScore && nextUnits < bestUnits
    const earlierTie = nextScore === bestScore && nextUnits === bestUnits && index < bestIndex
    if (nextScore < bestScore || betterUnits || earlierTie) {
      best = candidate
      bestScore = nextScore
      bestUnits = nextUnits
      bestIndex = index
    }
  }
  return best
}

function fitReason(recipe: Recipe, recentlyFailed: readonly IngredientName[]): string {
  if (recentlyFailed.length > 0) {
    return `Cabe con el stock y evita ${recentlyFailed.join(', ')}: ${recipe.name}`
  }
  return `Cabe con el stock: ${recipe.name}`
}

function shortfallReason(recipe: Recipe, recentlyFailed: readonly IngredientName[]): string {
  if (recentlyFailed.length > 0) {
    return `No cabe del todo, pero evita ${recentlyFailed.join(', ')}: ${recipe.name}`
  }
  return `La de menos unidades sin stock completo: ${recipe.name}`
}

function clashReason(recipe: Recipe): string {
  return `Todas chocan con el fallo reciente; la de menos unidades: ${recipe.name}`
}
