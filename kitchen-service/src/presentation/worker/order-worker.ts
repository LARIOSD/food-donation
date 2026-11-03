import { logError } from '../../errors.js'
import { parseQueueMessage } from '../../adapters/SqsQueue.js'
import { processOrder } from '../../application/process-order.service.js'
import { RECIPES } from '../../domain/recipes.js'
import { resolve } from '../api/container.js'

export type OrderQueueEvent = {
  Records?: Array<{ body?: string }>
}

export async function handleOrderQueue(
  event: OrderQueueEvent,
  process: (orderId: string) => Promise<void> = processQueuedOrder,
): Promise<void> {
  for (const record of event.Records ?? []) {
    const parsed = parseQueueMessage(record.body)
    if (parsed.kind === 'discard') {
      logError(parsed.reason, { body: (record.body ?? '').slice(0, 200) })
      throw parsed.reason
    }
    await process(parsed.orderId)
  }
}

async function processQueuedOrder(orderId: string): Promise<void> {
  await processOrder({
    orderId,
    orders: resolve('OrdersRepo'),
    events: resolve('OrderEventsRepo'),
    pantry: resolve('PantryPort'),
    recipes: RECIPES,
    publisher: resolve('KitchenEventPort'),
  })
}
