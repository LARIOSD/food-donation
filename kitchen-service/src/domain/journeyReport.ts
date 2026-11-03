import { INGREDIENTS, ORDER_STATUS, type IngredientName, type Order, type OrderStatus } from './types.js'

export type JourneyCounts = Record<OrderStatus, number>

export type IngredientTally = {
  ingredient: IngredientName
  orders: number
}

export type PurchaseTally = {
  ingredient: IngredientName
  quantityBought: number
}

export type JourneyOverlap = {
  ingredient: IngredientName
  failedOrders: number
  quantityBought: number
}

export type JourneyReportFacts = {
  counts: JourneyCounts
  failures: IngredientTally[]
  purchases: PurchaseTally[]
  overlap: JourneyOverlap[]
}

export type PurchaseAmount = {
  ingredient: string
  quantityBought: number
}

export function journeyReportFacts(orders: readonly Order[], purchases: readonly PurchaseAmount[]): JourneyReportFacts {
  const counts: JourneyCounts = {
    queued: 0,
    preparing: 0,
    delivered: 0,
    failed: 0,
  }
  const failedOrders = new Map<IngredientName, number>()

  for (const order of orders) {
    counts[order.status] += 1
    if (order.status !== ORDER_STATUS.failed) continue
    for (const ingredient of ingredientsIn(order.error)) {
      failedOrders.set(ingredient, (failedOrders.get(ingredient) ?? 0) + 1)
    }
  }

  const bought = new Map<IngredientName, number>()
  for (const purchase of purchases) {
    if (!isKnownIngredient(purchase.ingredient)) continue
    bought.set(purchase.ingredient, (bought.get(purchase.ingredient) ?? 0) + purchase.quantityBought)
  }

  const failures = tally(failedOrders)
  const purchaseRows = [...bought.entries()]
    .map(([ingredient, quantityBought]) => ({ ingredient, quantityBought }))
    .sort((a, b) => a.ingredient.localeCompare(b.ingredient))
  const overlap = INGREDIENTS.flatMap((ingredient) => {
    const failed = failedOrders.get(ingredient) ?? 0
    const quantityBought = bought.get(ingredient) ?? 0
    if (failed === 0 || quantityBought === 0) return []
    return [{ ingredient, failedOrders: failed, quantityBought }]
  })

  return { counts, failures, purchases: purchaseRows, overlap }
}

function ingredientsIn(error: string | undefined): IngredientName[] {
  if (!error) return []
  return INGREDIENTS.filter((name) => error.includes(name))
}

function isKnownIngredient(value: string): value is IngredientName {
  return INGREDIENTS.some((name) => name === value)
}

function tally(counts: ReadonlyMap<IngredientName, number>): IngredientTally[] {
  return [...counts.entries()]
    .map(([ingredient, orders]) => ({ ingredient, orders }))
    .sort((a, b) => a.ingredient.localeCompare(b.ingredient))
}
