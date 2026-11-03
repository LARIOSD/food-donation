import type { HttpRequest, HttpResponse } from '../http.js'
import { validatedBody } from '../http.js'
import { resolve } from '../container.js'
import { RECIPES } from '../../../domain/recipes.js'
import { ASSISTANT_UNAVAILABLE } from '../../../domain/messages.js'
import { createOrders as createOrdersService } from '../../../application/create-orders.service.js'
import { runAnalyticsInsights } from '../../../application/analytics-insights.service.js'
import { runAssistant } from '../../../application/assistant.service.js'
import { runJourneyReport } from '../../../application/journey-report.service.js'
import { runPreviewBatch } from '../../../application/preview-batch.service.js'
import type { AssistantBody } from '../schemas/assistant.schema.js'
import { CONFIG } from '../../../config.js'
import { logError } from '../../../errors.js'

function readIdempotencyKey(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined
  const key = raw.trim()
  return key.length > 0 ? key : undefined
}

export async function postAssistant(req: HttpRequest, res: HttpResponse): Promise<void> {
  const value = validatedBody<AssistantBody>(req.body)
  const orders = resolve('OrdersRepo')
  const events = resolve('OrderEventsRepo')
  const pantry = resolve('PantryPort')
  const queue = resolve('QueuePort')
  const assistant = resolve('AssistantPort')

  if (value.confirm) {
    const created = await createOrdersService({
      count: value.confirm.count,
      recipes: RECIPES,
      orders,
      events,
      queue,
      idempotencyKey: readIdempotencyKey(req.header('idempotency-key')),
    })
    res.json({
      available: true,
      text: `Listo: salieron ${created.length} platos pa' la olla.`,
      created,
    })
    return
  }

  if (value.preview) {
    try {
      const reply = await runPreviewBatch({
        count: value.preview.count,
        recipes: RECIPES,
        pantry,
        orders,
      })
      res.json(reply)
    } catch (cause: unknown) {
      logError(cause)
      res.status(503).json({ available: false, text: ASSISTANT_UNAVAILABLE })
    }
    return
  }

  if (value.report) {
    try {
      const reply = await runJourneyReport({
        orders,
        pantry,
        assistant,
        recipes: RECIPES,
      })
      res.json(reply)
    } catch (cause: unknown) {
      logError(cause)
      res.status(503).json({ available: false, text: ASSISTANT_UNAVAILABLE })
    }
    return
  }

  if (value.analyticsInsights) {
    try {
      const reply = await runAnalyticsInsights({
        from: value.analyticsInsights.from,
        to: value.analyticsInsights.to,
        orders,
        pantry,
        assistant,
        recipes: RECIPES,
      })
      res.json(reply)
    } catch (cause: unknown) {
      logError(cause)
      res.status(503).json({ available: false, text: ASSISTANT_UNAVAILABLE, insights: [] })
    }
    return
  }

  try {
    const reply = await runAssistant({
      messages: value.messages ?? [],
      assistant,
      orders,
      events,
      pantry,
      recipes: RECIPES,
      maxOrderCount: CONFIG.maxOrderCount,
      docs: resolve('JourneyDocsPort'),
    })
    res.json(reply)
  } catch (cause: unknown) {
    logError(cause)
    res.status(503).json({ available: false, text: ASSISTANT_UNAVAILABLE })
  }
}
