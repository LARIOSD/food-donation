import { ANALYTICS_ORDER_LIMIT } from '../domain/analytics.js'
import {
  assessBatch,
  collectMarketEvidence,
  previewText,
  type BatchAssessment,
} from '../domain/batchRisk.js'
import type { Order, Recipe } from '../domain/types.js'
import type { OrdersRepo } from '../ports/OrdersRepo.js'
import type { PantryPort } from '../ports/PantryPort.js'

export type PreviewBatchReply = BatchAssessment & {
  available: boolean
  text: string
}

export async function runPreviewBatch(input: {
  count: number
  recipes: Recipe[]
  pantry: PantryPort
  orders?: OrdersRepo
}): Promise<PreviewBatchReply> {
  const inventory = await input.pantry.getInventory()
  const [purchases, orders] = await Promise.all([
    input.pantry.getPurchases(),
    readOrders(input.orders),
  ])
  const evidence = collectMarketEvidence(orders, purchases)
  const facts = assessBatch({
    recipes: input.recipes,
    inventory,
    count: input.count,
    evidence,
  })
  return { ...facts, available: true, text: previewText(facts) }
}

async function readOrders(orders?: OrdersRepo): Promise<Order[]> {
  if (!orders) return []
  const listed = await orders.listOrders(ANALYTICS_ORDER_LIMIT)
  return listed.orders
}
