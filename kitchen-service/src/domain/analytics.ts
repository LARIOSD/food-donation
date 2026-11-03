import { INGREDIENTS, ORDER_STATUS, type IngredientName, type OrderStatus, type Recipe } from './types.js'
import type { PantryPurchase } from '../ports/PantryPort.js'

export const ANALYTICS_ORDER_LIMIT = 2000
export const ANALYTICS_MAX_RANGE_MS = 90 * 24 * 60 * 60 * 1000
export const ANALYTICS_HOUR_BUCKET_MS = 48 * 60 * 60 * 1000
const RESTOCK_MIN_DELIVERED = 4
const RESTOCK_RATIO = 0.5
const CYCLE_SLOWDOWN_RATIO = 0.2
const CYCLE_MIN_SAMPLES = 5

export type AnalyticsOrder = {
  id: string
  recipeId: string
  status: OrderStatus
  error?: string
  createdAt: string
  updatedAt?: string
}

export type AnalyticsBucketGranularity = 'hour' | 'day'

export type AnalyticsTotals = {
  orders: number
  queued: number
  preparing: number
  delivered: number
  failed: number
  pending: number
  purchaseCount: number
  quantityBought: number
  avgCycleMs: number | null
  measuredCycles: number
}

export type AnalyticsComparison = {
  metric: string
  current: number
  previous: number
  absolute: number
  percent: number | null
}

export type AnalyticsBucket = {
  period: string
  orders: number
  delivered: number
  failed: number
  pending: number
  quantityBought: number
  purchaseCount: number
  avgCycleMs: number | null
}

export type IngredientMetric = {
  ingredient: IngredientName
  consumed: number
  deliveredPlates: number
  purchaseCount: number
  quantityBought: number
  partialPurchases: number
  failedOrders: number
  stockNow: number
}

export type RecipeMetric = {
  recipeId: string
  name: string
  orders: number
}

export type AnalyticsSituationLevel = 'critical' | 'attention' | 'normal'

export type AnalyticsSituation = {
  level: AnalyticsSituationLevel
  code: string
  message: string
  ingredient?: IngredientName
  metric?: string
  current?: number
  previous?: number
}

export type AnalyticsFacts = {
  from: string
  to: string
  previousFrom: string
  previousTo: string
  granularity: AnalyticsBucketGranularity
  complete: boolean
  totals: AnalyticsTotals | null
  previousTotals: AnalyticsTotals | null
  comparisons: AnalyticsComparison[]
  buckets: AnalyticsBucket[]
  ingredients: IngredientMetric[]
  recipes: RecipeMetric[]
  situations: AnalyticsSituation[]
  notes: string[]
}

export type AnalyticsInsightEvidence = {
  period: string
  metric: string
  current: number
  previous?: number
  absolute?: number
  percent?: number | null
}

export type AnalyticsInsight = {
  observation: string
  context: string
  recommendation: string
  evidence: AnalyticsInsightEvidence
}

export function previousRange(from: string, to: string): { previousFrom: string; previousTo: string } {
  const fromMs = Date.parse(from)
  const toMs = Date.parse(to)
  const duration = toMs - fromMs
  return {
    previousFrom: new Date(fromMs - duration).toISOString(),
    previousTo: new Date(fromMs - 1).toISOString(),
  }
}

export function chooseGranularity(from: string, to: string): AnalyticsBucketGranularity {
  return Date.parse(to) - Date.parse(from) <= ANALYTICS_HOUR_BUCKET_MS ? 'hour' : 'day'
}

export function buildAnalyticsFacts(input: {
  from: string
  to: string
  currentOrders: readonly AnalyticsOrder[]
  previousOrders: readonly AnalyticsOrder[]
  currentPurchases: readonly PantryPurchase[]
  previousPurchases: readonly PantryPurchase[]
  inventory: Record<string, number>
  recipes: readonly Recipe[]
  currentComplete: boolean
  previousComplete: boolean
}): AnalyticsFacts {
  const { previousFrom, previousTo } = previousRange(input.from, input.to)
  const notes: string[] = []
  notes.push('El tiempo es lo que tardó cada pedido servido, desde que se pidió hasta que se entregó.')
  notes.push('No hay historial de intentos de compra sin disponibilidad ni serie de inventario.')

  if (!input.currentComplete || !input.previousComplete) {
    notes.push('El rango supera el tope de pedidos. Acota las fechas para ver métricas.')
    return {
      from: input.from,
      to: input.to,
      previousFrom,
      previousTo,
      granularity: chooseGranularity(input.from, input.to),
      complete: false,
      totals: null,
      previousTotals: null,
      comparisons: [],
      buckets: [],
      ingredients: [],
      recipes: [],
      situations: [],
      notes,
    }
  }

  const recipesById = new Map(input.recipes.map((recipe) => [recipe.id, recipe]))
  const currentTotals = periodTotals(input.currentOrders, input.currentPurchases)
  const previousTotals = periodTotals(input.previousOrders, input.previousPurchases)
  const granularity = chooseGranularity(input.from, input.to)
  const buckets = buildBuckets(input.from, input.to, granularity, input.currentOrders, input.currentPurchases)
  const ingredients = buildIngredientMetrics(
    input.currentOrders,
    input.currentPurchases,
    input.inventory,
    recipesById,
  )
  const recipes = buildRecipeMetrics(input.currentOrders, recipesById)
  const comparisons = buildComparisons(currentTotals, previousTotals)
  const situations = buildSituations(ingredients, currentTotals, previousTotals)

  if (input.currentOrders.length === 0) {
    notes.push('No hay pedidos en el período analizado.')
  }
  if (previousTotals.orders === 0) {
    notes.push('No existe suficiente información histórica para determinar una tendencia confiable.')
  }

  return {
    from: input.from,
    to: input.to,
    previousFrom,
    previousTo,
    granularity,
    complete: true,
    totals: currentTotals,
    previousTotals,
    comparisons,
    buckets,
    ingredients,
    recipes,
    situations,
    notes,
  }
}

export function periodTotals(
  orders: readonly AnalyticsOrder[],
  purchases: readonly PantryPurchase[],
): AnalyticsTotals {
  const counts: Record<OrderStatus, number> = {
    queued: 0,
    preparing: 0,
    delivered: 0,
    failed: 0,
  }
  let cycleSum = 0
  let measuredCycles = 0
  for (const order of orders) {
    counts[order.status] += 1
    const cycle = cycleMs(order)
    if (cycle !== null) {
      cycleSum += cycle
      measuredCycles += 1
    }
  }
  let quantityBought = 0
  for (const purchase of purchases) quantityBought += purchase.quantityBought
  return {
    orders: orders.length,
    queued: counts.queued,
    preparing: counts.preparing,
    delivered: counts.delivered,
    failed: counts.failed,
    pending: counts.queued + counts.preparing,
    purchaseCount: purchases.length,
    quantityBought,
    avgCycleMs: measuredCycles > 0 ? cycleSum / measuredCycles : null,
    measuredCycles,
  }
}

export function buildComparisons(current: AnalyticsTotals, previous: AnalyticsTotals): AnalyticsComparison[] {
  const rows = [
    compare('orders', current.orders, previous.orders),
    compare('delivered', current.delivered, previous.delivered),
    compare('failed', current.failed, previous.failed),
    compare('pending', current.pending, previous.pending),
    compare('purchaseCount', current.purchaseCount, previous.purchaseCount),
    compare('quantityBought', current.quantityBought, previous.quantityBought),
  ]
  if (current.avgCycleMs !== null && previous.avgCycleMs !== null) {
    rows.push(compare('avgCycleMs', current.avgCycleMs, previous.avgCycleMs))
  }
  return rows
}

export function buildSituations(
  ingredients: readonly IngredientMetric[],
  current: AnalyticsTotals,
  previous: AnalyticsTotals,
): AnalyticsSituation[] {
  const situations: AnalyticsSituation[] = []

  for (const row of ingredients) {
    if (row.failedOrders > 0 && row.stockNow === 0) {
      situations.push({
        level: 'critical',
        code: 'stockout-with-failures',
        ingredient: row.ingredient,
        message: `${row.ingredient} no está disponible y aparecen fallos por ese ingrediente.`,
        current: row.failedOrders,
      })
    }
  }

  const restocks = ingredients.filter((row) => (
    row.deliveredPlates >= RESTOCK_MIN_DELIVERED
    && row.purchaseCount >= row.deliveredPlates * RESTOCK_RATIO
  ))
  if (restocks.length > 3) {
    const names = restocks.slice(0, 3).map((row) => row.ingredient)
    situations.push({
      level: 'attention',
      code: 'frequent-restock-group',
      message: `${restocks.length} ingredientes requirieron reposición con frecuencia (p. ej. ${names.join(', ')}).`,
      current: restocks.length,
    })
  } else {
    for (const row of restocks) {
      situations.push({
        level: 'attention',
        code: 'frequent-restock',
        ingredient: row.ingredient,
        message: `${row.ingredient} requirió reposición en una proporción alta de los platos servidos.`,
        current: row.purchaseCount,
        previous: row.deliveredPlates,
      })
    }
  }

  if (
    current.avgCycleMs !== null
    && previous.avgCycleMs !== null
    && current.measuredCycles >= CYCLE_MIN_SAMPLES
    && previous.measuredCycles >= CYCLE_MIN_SAMPLES
    && current.avgCycleMs >= previous.avgCycleMs * (1 + CYCLE_SLOWDOWN_RATIO)
  ) {
    situations.push({
      level: 'attention',
      code: 'cycle-slowdown',
      metric: 'avgCycleMs',
      message: 'Los pedidos servidos tardaron más que en el período anterior.',
      current: current.avgCycleMs,
      previous: previous.avgCycleMs,
    })
  }

  if (situations.length === 0) {
    situations.push({
      level: 'normal',
      code: 'within-expected',
      message: 'Operación dentro del comportamiento esperado para el período.',
    })
  }

  return situations
}

export function acceptInsight(insight: AnalyticsInsight, facts: AnalyticsFacts): boolean {
  if (!facts.complete || !facts.totals) return false
  const evidence = insight.evidence
  if (!evidence || typeof evidence.metric !== 'string' || typeof evidence.period !== 'string') return false
  if (typeof evidence.current !== 'number' || !Number.isFinite(evidence.current)) return false

  const comparison = facts.comparisons.find((row) => row.metric === evidence.metric)
  if (comparison) {
    if (!sameNumber(evidence.current, comparison.current)) return false
    if (evidence.previous !== undefined && !sameNumber(evidence.previous, comparison.previous)) return false
    if (evidence.absolute !== undefined && !sameNumber(evidence.absolute, comparison.absolute)) return false
    if (evidence.percent !== undefined && evidence.percent !== null) {
      if (comparison.percent === null) return false
      if (!sameNumber(evidence.percent, comparison.percent)) return false
    }
    if (facts.previousTotals && facts.previousTotals.orders === 0 && evidence.previous !== undefined) {
      return false
    }
    return true
  }

  const ingredient = facts.ingredients.find((row) => row.ingredient === evidence.metric)
  if (ingredient) {
    const allowed = [ingredient.consumed, ingredient.quantityBought, ingredient.purchaseCount, ingredient.failedOrders]
    return allowed.some((value) => sameNumber(evidence.current, value))
  }

  const recipe = facts.recipes.find((row) => row.recipeId === evidence.metric || row.name === evidence.metric)
  if (recipe) return sameNumber(evidence.current, recipe.orders)

  return false
}

function buildBuckets(
  from: string,
  to: string,
  granularity: AnalyticsBucketGranularity,
  orders: readonly AnalyticsOrder[],
  purchases: readonly PantryPurchase[],
): AnalyticsBucket[] {
  const keys = enumerateBuckets(from, to, granularity)
  const map = new Map<string, {
    orders: number
    delivered: number
    failed: number
    pending: number
    quantityBought: number
    purchaseCount: number
    cycleSum: number
    measuredCycles: number
  }>()
  for (const key of keys) {
    map.set(key, {
      orders: 0,
      delivered: 0,
      failed: 0,
      pending: 0,
      quantityBought: 0,
      purchaseCount: 0,
      cycleSum: 0,
      measuredCycles: 0,
    })
  }

  for (const order of orders) {
    const key = bucketKey(order.createdAt, granularity)
    const row = map.get(key)
    if (!row) continue
    row.orders += 1
    if (order.status === ORDER_STATUS.delivered) row.delivered += 1
    if (order.status === ORDER_STATUS.failed) row.failed += 1
    if (order.status === ORDER_STATUS.queued || order.status === ORDER_STATUS.preparing) row.pending += 1
    const cycle = cycleMs(order)
    if (cycle !== null) {
      row.cycleSum += cycle
      row.measuredCycles += 1
    }
  }

  for (const purchase of purchases) {
    const key = bucketKey(purchase.at, granularity)
    const row = map.get(key)
    if (!row) continue
    row.purchaseCount += 1
    row.quantityBought += purchase.quantityBought
  }

  return keys.map((period) => {
    const row = map.get(period)!
    return {
      period,
      orders: row.orders,
      delivered: row.delivered,
      failed: row.failed,
      pending: row.pending,
      quantityBought: row.quantityBought,
      purchaseCount: row.purchaseCount,
      avgCycleMs: row.measuredCycles > 0 ? row.cycleSum / row.measuredCycles : null,
    }
  })
}

function buildIngredientMetrics(
  orders: readonly AnalyticsOrder[],
  purchases: readonly PantryPurchase[],
  inventory: Record<string, number>,
  recipesById: ReadonlyMap<string, Recipe>,
): IngredientMetric[] {
  const consumed = new Map<IngredientName, number>()
  const deliveredPlates = new Map<IngredientName, number>()
  const failedOrders = new Map<IngredientName, number>()
  const purchaseCount = new Map<IngredientName, number>()
  const quantityBought = new Map<IngredientName, number>()
  const partialPurchases = new Map<IngredientName, number>()

  for (const order of orders) {
    if (order.status === ORDER_STATUS.delivered) {
      const recipe = recipesById.get(order.recipeId)
      if (recipe) {
        for (const item of recipe.items) {
          consumed.set(item.ingredient, (consumed.get(item.ingredient) ?? 0) + item.quantity)
          deliveredPlates.set(item.ingredient, (deliveredPlates.get(item.ingredient) ?? 0) + 1)
        }
      }
    }
    if (order.status === ORDER_STATUS.failed) {
      for (const ingredient of ingredientsIn(order.error)) {
        failedOrders.set(ingredient, (failedOrders.get(ingredient) ?? 0) + 1)
      }
    }
  }

  for (const purchase of purchases) {
    if (!isKnownIngredient(purchase.ingredient)) continue
    purchaseCount.set(purchase.ingredient, (purchaseCount.get(purchase.ingredient) ?? 0) + 1)
    quantityBought.set(
      purchase.ingredient,
      (quantityBought.get(purchase.ingredient) ?? 0) + purchase.quantityBought,
    )
    if (purchase.quantityBought < purchase.quantity) {
      partialPurchases.set(
        purchase.ingredient,
        (partialPurchases.get(purchase.ingredient) ?? 0) + 1,
      )
    }
  }

  return INGREDIENTS.map((ingredient) => ({
    ingredient,
    consumed: consumed.get(ingredient) ?? 0,
    deliveredPlates: deliveredPlates.get(ingredient) ?? 0,
    purchaseCount: purchaseCount.get(ingredient) ?? 0,
    quantityBought: quantityBought.get(ingredient) ?? 0,
    partialPurchases: partialPurchases.get(ingredient) ?? 0,
    failedOrders: failedOrders.get(ingredient) ?? 0,
    stockNow: typeof inventory[ingredient] === 'number' ? inventory[ingredient] : 0,
  })).sort((a, b) => a.ingredient.localeCompare(b.ingredient))
}

function buildRecipeMetrics(
  orders: readonly AnalyticsOrder[],
  recipesById: ReadonlyMap<string, Recipe>,
): RecipeMetric[] {
  const counts = new Map<string, number>()
  for (const order of orders) {
    counts.set(order.recipeId, (counts.get(order.recipeId) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([recipeId, count]) => ({
      recipeId,
      name: recipesById.get(recipeId)?.name ?? recipeId,
      orders: count,
    }))
    .sort((a, b) => b.orders - a.orders || a.name.localeCompare(b.name))
}

function compare(metric: string, current: number, previous: number): AnalyticsComparison {
  const absolute = current - previous
  const percent = previous > 0 ? (absolute / previous) * 100 : null
  return { metric, current, previous, absolute, percent }
}

function cycleMs(order: AnalyticsOrder): number | null {
  if (order.status !== ORDER_STATUS.delivered) return null
  if (!order.updatedAt) return null
  const start = Date.parse(order.createdAt)
  const end = Date.parse(order.updatedAt)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
  return end - start
}

function enumerateBuckets(from: string, to: string, granularity: AnalyticsBucketGranularity): string[] {
  const keys: string[] = []
  let cursor = alignBucket(Date.parse(from), granularity)
  const end = Date.parse(to)
  while (cursor <= end) {
    keys.push(bucketKey(new Date(cursor).toISOString(), granularity))
    cursor += granularity === 'hour' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000
  }
  return keys
}

function alignBucket(ms: number, granularity: AnalyticsBucketGranularity): number {
  const date = new Date(ms)
  if (granularity === 'hour') {
    date.setUTCMinutes(0, 0, 0)
  } else {
    date.setUTCHours(0, 0, 0, 0)
  }
  return date.getTime()
}

function bucketKey(iso: string, granularity: AnalyticsBucketGranularity): string {
  const date = new Date(iso)
  if (granularity === 'hour') {
    return `${date.toISOString().slice(0, 13)}:00:00.000Z`
  }
  return `${date.toISOString().slice(0, 10)}T00:00:00.000Z`
}

function ingredientsIn(error: string | undefined): IngredientName[] {
  if (!error) return []
  return INGREDIENTS.filter((name) => error.includes(name))
}

function isKnownIngredient(value: string): value is IngredientName {
  return INGREDIENTS.some((name) => name === value)
}

function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.01
}
