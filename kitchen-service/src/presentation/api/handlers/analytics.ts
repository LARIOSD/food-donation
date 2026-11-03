import type { HttpRequest, HttpResponse } from '../http.js'
import { resolve } from '../container.js'
import { RECIPES } from '../../../domain/recipes.js'
import { runAnalytics } from '../../../application/analytics.service.js'

export async function getAnalytics(req: HttpRequest, res: HttpResponse): Promise<void> {
  const from = String(req.query.from)
  const to = String(req.query.to)
  const facts = await runAnalytics({
    from,
    to,
    orders: resolve('OrdersRepo'),
    pantry: resolve('PantryPort'),
    recipes: RECIPES,
  })
  res.json(facts)
}
