import type { HttpRequest, HttpResponse } from '../http.js'
import { RECIPES } from '../../../domain/recipes.js'

export function getRecipes(_req: HttpRequest, res: HttpResponse): void {
  res.json({ recipes: RECIPES })
}
