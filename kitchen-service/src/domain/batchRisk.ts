import { DomainError } from '../errors.js'
import { NO_RECIPES } from './messages.js'
import { recipeFits, type InventorySnapshot } from './pickRecipe.js'
import { pickRandomRecipe } from './pickRandomRecipe.js'
import {
  INGREDIENTS,
  ORDER_STATUS,
  isIngredient,
  type IngredientName,
  type Order,
  type Recipe,
} from './types.js'

export const PREVIEW_DRAWS = 100
const COVERAGE = 80

export type PreviewRecipe = {
  id: string
  name: string
}

export type PreviewBottleneck = {
  ingredient: IngredientName
  drawsOver: number
}

export type PreviewBestEffort = {
  count: number
  coveredDraws: number
}

export type MarketPartial = {
  ingredient: IngredientName
  requests: number
  bought: number
}

export type MarketEvidence = {
  denied: IngredientName[]
  partial: MarketPartial[]
}

export type BatchAssessment = {
  count: number
  draws: number
  coveredDraws: number
  saferCount: number
  bestEffort: PreviewBestEffort
  bottleneck: PreviewBottleneck | null
  fitting: PreviewRecipe[]
  short: PreviewRecipe[]
  marketDenied: IngredientName[]
  marketPartial: MarketPartial[]
  marketRiskDraws: number
  marketUnknownDraws: number
  hasMarketEvidence: boolean
}

export type PurchaseAmount = {
  ingredient: string
  quantity: number
  quantityBought: number
}

export function emptyMarketEvidence(): MarketEvidence {
  return { denied: [], partial: [] }
}

export function collectMarketEvidence(
  orders: readonly Order[],
  purchases: readonly PurchaseAmount[],
): MarketEvidence {
  const denied = new Set<IngredientName>()
  for (const order of orders) {
    if (order.status !== ORDER_STATUS.failed) continue
    for (const ingredient of ingredientsIn(order.error)) denied.add(ingredient)
  }

  const partialMap = new Map<IngredientName, { requests: number; bought: number }>()
  for (const purchase of purchases) {
    if (!isIngredient(purchase.ingredient)) continue
    if (!Number.isInteger(purchase.quantity) || !Number.isInteger(purchase.quantityBought)) continue
    if (purchase.quantityBought >= purchase.quantity) continue
    const current = partialMap.get(purchase.ingredient) ?? { requests: 0, bought: 0 }
    current.requests += purchase.quantity
    current.bought += purchase.quantityBought
    partialMap.set(purchase.ingredient, current)
  }

  return {
    denied: [...denied].sort((a, b) => a.localeCompare(b)),
    partial: [...partialMap.entries()]
      .map(([ingredient, amounts]) => ({
        ingredient,
        requests: amounts.requests,
        bought: amounts.bought,
      }))
      .sort((a, b) => a.ingredient.localeCompare(b.ingredient)),
  }
}

export function assessBatch(input: {
  recipes: Recipe[]
  inventory: InventorySnapshot
  count: number
  evidence?: MarketEvidence
  random?: () => number
}): BatchAssessment {
  if (input.recipes.length === 0) throw new DomainError(NO_RECIPES)

  const evidence = input.evidence ?? emptyMarketEvidence()
  const denied = new Set(evidence.denied)

  const fitting: PreviewRecipe[] = []
  const short: PreviewRecipe[] = []
  for (const recipe of input.recipes) {
    const row = { id: recipe.id, name: recipe.name }
    if (recipeFits(recipe, input.inventory)) fitting.push(row)
    else short.push(row)
  }

  const covered = new Array<number>(input.count + 1).fill(0)
  const over = new Map<IngredientName, number>()
  let marketRiskDraws = 0
  let marketUnknownDraws = 0

  for (let draw = 0; draw < PREVIEW_DRAWS; draw += 1) {
    const demand = new Map<IngredientName, number>()
    let fitsThrough = 0
    for (let plate = 1; plate <= input.count; plate += 1) {
      const recipe = pickRandomRecipe(input.recipes, input.random)
      for (const item of recipe.items) {
        demand.set(item.ingredient, (demand.get(item.ingredient) ?? 0) + item.quantity)
      }
      if (fitsThrough === plate - 1 && demandFits(demand, input.inventory)) fitsThrough = plate
      if (fitsThrough === plate) covered[plate] += 1
    }
    if (fitsThrough < input.count) {
      const shortfall = shortfallIngredients(demand, input.inventory)
      const limiting = limitingIngredient(demand, input.inventory)
      if (limiting) over.set(limiting, (over.get(limiting) ?? 0) + 1)
      if (shortfall.some((ingredient) => denied.has(ingredient))) marketRiskDraws += 1
      else marketUnknownDraws += 1
    }
  }

  let saferCount = 0
  for (let plate = 1; plate <= input.count; plate += 1) {
    if ((covered[plate] ?? 0) >= COVERAGE) saferCount = plate
  }

  return {
    count: input.count,
    draws: PREVIEW_DRAWS,
    coveredDraws: covered[input.count] ?? 0,
    saferCount,
    bestEffort: pickBestEffort(covered, input.count),
    bottleneck: pickBottleneck(over),
    fitting,
    short,
    marketDenied: evidence.denied,
    marketPartial: evidence.partial,
    marketRiskDraws,
    marketUnknownDraws,
    hasMarketEvidence: evidence.denied.length > 0 || evidence.partial.length > 0,
  }
}

function demandFits(demand: ReadonlyMap<IngredientName, number>, inventory: InventorySnapshot): boolean {
  for (const [ingredient, quantity] of demand) {
    if ((inventory[ingredient] ?? 0) < quantity) return false
  }
  return true
}

function shortfallIngredients(
  demand: ReadonlyMap<IngredientName, number>,
  inventory: InventorySnapshot,
): IngredientName[] {
  const short: IngredientName[] = []
  for (const ingredient of INGREDIENTS) {
    const deficit = (demand.get(ingredient) ?? 0) - (inventory[ingredient] ?? 0)
    if (deficit > 0) short.push(ingredient)
  }
  return short
}

function limitingIngredient(
  demand: ReadonlyMap<IngredientName, number>,
  inventory: InventorySnapshot,
): IngredientName | null {
  let best: IngredientName | null = null
  let bestDeficit = 0
  for (const ingredient of INGREDIENTS) {
    const deficit = (demand.get(ingredient) ?? 0) - (inventory[ingredient] ?? 0)
    if (deficit <= 0) continue
    if (!best || deficit > bestDeficit || (deficit === bestDeficit && ingredient < best)) {
      best = ingredient
      bestDeficit = deficit
    }
  }
  return best
}

function pickBestEffort(covered: readonly number[], count: number): PreviewBestEffort {
  let best: PreviewBestEffort = { count: 1, coveredDraws: covered[1] ?? 0 }
  for (let plate = 2; plate <= count; plate += 1) {
    const coveredDraws = covered[plate] ?? 0
    if (coveredDraws > best.coveredDraws || (coveredDraws === best.coveredDraws && plate > best.count)) {
      best = { count: plate, coveredDraws }
    }
  }
  return best
}

function pickBottleneck(over: ReadonlyMap<IngredientName, number>): PreviewBottleneck | null {
  let best: PreviewBottleneck | null = null
  for (const [ingredient, drawsOver] of over) {
    if (!best || drawsOver > best.drawsOver || (drawsOver === best.drawsOver && ingredient < best.ingredient)) {
      best = { ingredient, drawsOver }
    }
  }
  return best
}

export function previewText(facts: BatchAssessment): string {
  const bottleneck = facts.bottleneck
    ? ` El cuello de botella es ${facts.bottleneck.ingredient}.`
    : ''
  const safer = facts.saferCount > 0 && facts.saferCount !== facts.count
    ? ` Con ${facts.saferCount} platos caben al menos 80 de 100 sorteos sin plaza.`
    : ''
  const risk = facts.marketRiskDraws > 0
    ? ` En ${facts.marketRiskDraws} sorteos el faltante choca con ingredientes que ya tumbaron un plato (${facts.marketDenied.join(', ')}).`
    : ''
  const unknown = !facts.hasMarketEvidence && facts.marketUnknownDraws > 0
    ? ` Hay ${facts.marketUnknownDraws} sorteos cortos sin evidencia de plaza.`
    : ''
  const partial = facts.marketPartial.length > 0
    ? ` La plaza entregó de a poco en ${facts.marketPartial.map((row) => `${row.ingredient} (${row.bought}/${row.requests})`).join(', ')}.`
    : ''
  return [
    `Para ${facts.count} platos, ${facts.coveredDraws} de ${facts.draws} sorteos caben sin ir a la plaza.`,
    bottleneck,
    safer,
    risk,
    unknown,
    partial,
  ].join('')
}

function ingredientsIn(error: string | undefined): IngredientName[] {
  if (!error) return []
  return INGREDIENTS.filter((name) => error.includes(name))
}
