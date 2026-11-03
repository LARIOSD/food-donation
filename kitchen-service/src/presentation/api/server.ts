import { CONFIG } from '../../config.js'
import type { HttpRequest, HttpResponse } from './http.js'
import { getHealth, getRecipes, getOrders, getOrderEvents, createOrders, getAnalytics } from './handlers/index.js'
import { handleError } from './middleware/handle-error.js'
import { validateRequest, type HttpRequestSchema } from './middleware/validate-request.js'
import { healthRequestSchema } from './schemas/health.schema.js'
import { recipesRequestSchema } from './schemas/recipes.schema.js'
import { listOrdersRequestSchema } from './schemas/list-orders.schema.js'
import { orderIdRequestSchema } from './schemas/order-id.schema.js'
import { createOrdersRequestSchema } from './schemas/create-orders.schema.js'
import { analyticsRequestSchema } from './schemas/analytics.schema.js'

type RouteHandler = (req: HttpRequest, res: HttpResponse) => Promise<void> | void

type Route = {
  method: 'GET' | 'POST'
  pattern: string
  schema: HttpRequestSchema
  handler: RouteHandler
}

const routes: Route[] = [
  { method: 'GET', pattern: '/health', schema: healthRequestSchema, handler: getHealth },
  { method: 'GET', pattern: '/recipes', schema: recipesRequestSchema, handler: getRecipes },
  { method: 'GET', pattern: '/orders', schema: listOrdersRequestSchema, handler: getOrders },
  { method: 'GET', pattern: '/orders/:id/events', schema: orderIdRequestSchema, handler: getOrderEvents },
  { method: 'POST', pattern: '/orders', schema: createOrdersRequestSchema, handler: createOrders },
  { method: 'GET', pattern: '/analytics', schema: analyticsRequestSchema, handler: getAnalytics },
]

export function applyCors(origin: string | undefined, res: HttpResponse, preflight: boolean): void {
  res.setHeader('Vary', 'Origin')
  if (origin === undefined || origin === '*' || !CONFIG.corsOrigins.includes(origin)) return
  res.setHeader('Access-Control-Allow-Origin', origin)
  if (!preflight) return
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Idempotency-Key')
}

export function respondInvalidJson(origin: string | undefined, res: HttpResponse): void {
  applyCors(origin, res, false)
  res.status(400).json({ error: 'JSON inválido' })
}

export async function handleHttp(req: HttpRequest, res: HttpResponse): Promise<void> {
  const origin = req.header('origin')
  const preflight = req.method === 'OPTIONS'
  applyCors(origin, res, preflight)
  if (preflight) {
    res.status(204).end()
    return
  }

  const matched = findRoute(req.method, req.path)
  if (!matched) {
    res.status(404).json({ error: 'No encontrado' })
    return
  }

  req.params = matched.params
  const failure = validateRequest(matched.route.schema, req)
  if (failure) {
    res.status(failure.statusCode).json(failure.body)
    return
  }

  try {
    await matched.route.handler(req, res)
  } catch (error: unknown) {
    handleError(error, res)
  }
}

function findRoute(method: string, path: string): { route: Route; params: Record<string, string> } | undefined {
  for (const route of routes) {
    if (route.method !== method) continue
    const params = matchPath(route.pattern, path)
    if (params) return { route, params }
  }
  return undefined
}

function matchPath(pattern: string, path: string): Record<string, string> | undefined {
  const patternParts = pattern.split('/').filter((part) => part.length > 0)
  const pathParts = path.split('/').filter((part) => part.length > 0)
  if (patternParts.length !== pathParts.length) return undefined
  const params: Record<string, string> = {}
  for (let index = 0; index < patternParts.length; index += 1) {
    const expected = patternParts[index]
    const actual = pathParts[index]
    if (expected === undefined || actual === undefined) return undefined
    if (expected.startsWith(':')) {
      try {
        params[expected.slice(1)] = decodeURIComponent(actual)
      } catch {
        return undefined
      }
      continue
    }
    if (expected !== actual) return undefined
  }
  return params
}
