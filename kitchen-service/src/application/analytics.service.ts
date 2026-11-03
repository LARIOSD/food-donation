import {
  ANALYTICS_ORDER_LIMIT,
  buildAnalyticsFacts,
  previousRange,
  type AnalyticsFacts,
} from '../domain/analytics.js'
import type { Recipe } from '../domain/types.js'
import type { OrdersRepo } from '../ports/OrdersRepo.js'
import type { PantryPort } from '../ports/PantryPort.js'

export async function runAnalytics(input: {
  from: string
  to: string
  orders: OrdersRepo
  pantry: PantryPort
  recipes: Recipe[]
}): Promise<AnalyticsFacts> {
  const { previousFrom, previousTo } = previousRange(input.from, input.to)
  const [currentWindow, previousWindow, currentPurchases, previousPurchases, inventory] = await Promise.all([
    input.orders.queryCreatedBetween(input.from, input.to, ANALYTICS_ORDER_LIMIT),
    input.orders.queryCreatedBetween(previousFrom, previousTo, ANALYTICS_ORDER_LIMIT),
    input.pantry.getPurchasesBetween(input.from, input.to),
    input.pantry.getPurchasesBetween(previousFrom, previousTo),
    input.pantry.getInventory(),
  ])

  return buildAnalyticsFacts({
    from: input.from,
    to: input.to,
    currentOrders: currentWindow.orders,
    previousOrders: previousWindow.orders,
    currentPurchases,
    previousPurchases,
    inventory,
    recipes: input.recipes,
    currentComplete: currentWindow.complete,
    previousComplete: previousWindow.complete,
  })
}
