import { ANALYTICS_ORDER_LIMIT } from '../domain/analytics.js'
import { ASSISTANT_UNAVAILABLE } from '../domain/messages.js'
import { assessBatch, collectMarketEvidence } from '../domain/batchRisk.js'
import { journeyReportFacts, type JourneyReportFacts } from '../domain/journeyReport.js'
import type { Recipe } from '../domain/types.js'
import { IntegrationError, logError } from '../errors.js'
import type { AssistantPort } from '../ports/AssistantPort.js'
import type { OrdersRepo } from '../ports/OrdersRepo.js'
import type { PantryPort } from '../ports/PantryPort.js'

/** Default next-batch size suggested in the closing report (matches the form default). */
export const REPORT_ADVICE_COUNT = 5

export type JourneyReportReply = {
  available: boolean
  text: string
  facts: JourneyReportFacts
}

export async function runJourneyReport(input: {
  orders: OrdersRepo
  pantry: PantryPort
  assistant: AssistantPort
  recipes: Recipe[]
}): Promise<JourneyReportReply> {
  const [listed, purchases, inventory] = await Promise.all([
    input.orders.listOrders(ANALYTICS_ORDER_LIMIT),
    input.pantry.getPurchases(),
    input.pantry.getInventory(),
  ])
  const orders = listed.orders
  const facts = journeyReportFacts(orders, purchases)
  const finished = facts.counts.delivered + facts.counts.failed
  if (finished === 0) {
    return {
      available: true,
      text: 'Aún no sale ningún plato.',
      facts,
    }
  }

  const evidence = collectMarketEvidence(orders, purchases)
  const batchAdvice = assessBatch({
    recipes: input.recipes,
    inventory,
    count: REPORT_ADVICE_COUNT,
    evidence,
  })

  try {
    const completion = await input.assistant.complete([
      {
        role: 'user',
        text: [
          'Redacta un informe corto en español para el cierre de la jornada.',
          'Responde solo en Markdown: un # de título y ## por sección (Resultados, Ingredientes y problemas, Compras, Próximo lote, Recomendaciones).',
          'Usa listas con guion; negrita solo en la etiqueta del ítem (por ejemplo **Pollo:** …).',
          'No inventes fecha, no pongas [Insertar fecha] y no añadas firma ni bloque de firma.',
          'Usa solo estos hechos. No inventes cifras ni digas que una compra pertenece a una orden.',
          'Si un ingrediente aparece en fallos y en compras, di que se compró y aun así hubo fallos por él.',
          'Recuerda: si la plaza responde 0, lo ya comprado queda en la bodega y el plato fallido no lo consume.',
          'En Próximo lote cita solo batchAdvice: cobertura sin plaza, riesgo de plaza, cantidad holgada (saferCount) y compras parciales.',
          'No inventes una probabilidad de la plaza. Si hasMarketEvidence es false, dilo.',
          'La cocina sigue sorteando la receta al azar; no propongas elegir el menú.',
          JSON.stringify({ journey: facts, batchAdvice }),
        ].join(' '),
      },
    ], [])
    if (completion.kind !== 'text' || completion.text.trim().length === 0) {
      throw new IntegrationError(ASSISTANT_UNAVAILABLE)
    }
    return { available: true, text: completion.text.trim(), facts }
  } catch (error: unknown) {
    logError(error)
    return {
      available: false,
      text: ASSISTANT_UNAVAILABLE,
      facts,
    }
  }
}
