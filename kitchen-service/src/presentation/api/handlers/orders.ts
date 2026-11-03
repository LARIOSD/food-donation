import type { HttpRequest, HttpResponse } from '../http.js'
import { validatedBody } from '../http.js'
import { resolve } from '../container.js'
import { RECIPES } from '../../../domain/recipes.js'
import { createOrders as createOrdersService } from '../../../application/create-orders.service.js'
import type { CreateOrdersBody } from '../schemas/create-orders.schema.js'

export async function getOrders(_req: HttpRequest, res: HttpResponse): Promise<void> {
  const repo = resolve('OrdersRepo')
  const orders = await repo.getAll()
  res.json({ orders })
}

export async function getOrderEvents(req: HttpRequest, res: HttpResponse): Promise<void> {
  const eventsRepo = resolve('OrderEventsRepo')
  const list = await eventsRepo.getByOrderId(String(req.params.id))
  res.json({ events: list })
}

export async function createOrders(req: HttpRequest, res: HttpResponse): Promise<void> {
  const body = validatedBody<CreateOrdersBody>(req.body)
  const orders = resolve('OrdersRepo')
  const events = resolve('OrderEventsRepo')
  const queue = resolve('QueuePort')
  const created = await createOrdersService({
    count: body.count,
    recipes: RECIPES,
    orders,
    events,
    queue,
    idempotencyKey: readIdempotencyKey(req.header('idempotency-key')),
  })
  res.status(202).json({ created })
}

function readIdempotencyKey(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined
  const key = raw.trim()
  return key.length > 0 ? key : undefined
}
