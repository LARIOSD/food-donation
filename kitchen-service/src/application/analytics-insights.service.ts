import {
  acceptInsight,
  type AnalyticsFacts,
  type AnalyticsInsight,
} from '../domain/analytics.js'
import { ASSISTANT_UNAVAILABLE } from '../domain/messages.js'
import type { Recipe } from '../domain/types.js'
import { IntegrationError, logError } from '../errors.js'
import type { AssistantPort } from '../ports/AssistantPort.js'
import type { OrdersRepo } from '../ports/OrdersRepo.js'
import type { PantryPort } from '../ports/PantryPort.js'
import { runAnalytics } from './analytics.service.js'

export type AnalyticsInsightsReply = {
  available: boolean
  text: string
  facts: AnalyticsFacts
  insights: AnalyticsInsight[]
}

export async function runAnalyticsInsights(input: {
  from: string
  to: string
  orders: OrdersRepo
  pantry: PantryPort
  assistant: AssistantPort
  recipes: Recipe[]
}): Promise<AnalyticsInsightsReply> {
  const facts = await runAnalytics({
    from: input.from,
    to: input.to,
    orders: input.orders,
    pantry: input.pantry,
    recipes: input.recipes,
  })

  if (!facts.complete || !facts.totals) {
    return {
      available: true,
      text: 'Acota el rango para generar insights.',
      facts,
      insights: [],
    }
  }

  if (facts.totals.orders === 0) {
    return {
      available: true,
      text: 'No hay pedidos en el período analizado.',
      facts,
      insights: [],
    }
  }

  try {
    const completion = await input.assistant.complete([
      {
        role: 'user',
        text: [
          'Redacta insights operativos en español a partir SOLO de estos hechos JSON.',
          'Responde únicamente con un JSON válido de la forma {"insights":[{"observation":"...","context":"...","recommendation":"...","evidence":{"period":"...","metric":"...","current":0,"previous":0,"absolute":0,"percent":0}}]}.',
          'Máximo 5 insights. Usa recommendation como sugerencia, nunca como orden.',
          'No inventes cifras, causas ni métricas. Si no hay tendencia confiable, dilo en observation.',
          'evidence.metric debe ser una clave de comparisons, un ingredient o un recipeId presentes en los hechos.',
          'Los números de evidence deben coincidir exactamente con los hechos.',
          'No propongas crear pedidos, comprar ni cambiar estados.',
          JSON.stringify({ facts }),
        ].join(' '),
      },
    ], [])
    if (completion.kind !== 'text' || completion.text.trim().length === 0) {
      throw new IntegrationError(ASSISTANT_UNAVAILABLE)
    }
    const insights = readInsights(completion.text).filter((insight) => acceptInsight(insight, facts))
    return {
      available: true,
      text: insights.length > 0
        ? 'Interpretación generada a partir de los hechos del período.'
        : 'No hubo una interpretación fiable a partir de los hechos.',
      facts,
      insights,
    }
  } catch (error: unknown) {
    logError(error)
    return {
      available: false,
      text: ASSISTANT_UNAVAILABLE,
      facts,
      insights: [],
    }
  }
}

function readInsights(raw: string): AnalyticsInsight[] {
  const jsonText = extractJson(raw)
  if (!jsonText) return []
  try {
    const parsed: unknown = JSON.parse(jsonText)
    if (typeof parsed !== 'object' || parsed === null || !('insights' in parsed) || !Array.isArray(parsed.insights)) {
      return []
    }
    return parsed.insights.flatMap((entry) => {
      const insight = readInsight(entry)
      return insight ? [insight] : []
    })
  } catch {
    return []
  }
}

function extractJson(raw: string): string | undefined {
  const trimmed = raw.trim()
  if (trimmed.startsWith('{')) return trimmed
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced?.[1]) return fenced[1].trim()
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start >= 0 && end > start) return trimmed.slice(start, end + 1)
  return undefined
}

function readInsight(value: unknown): AnalyticsInsight | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  if (!('observation' in value) || !('context' in value) || !('recommendation' in value) || !('evidence' in value)) {
    return undefined
  }
  if (
    typeof value.observation !== 'string'
    || typeof value.context !== 'string'
    || typeof value.recommendation !== 'string'
  ) {
    return undefined
  }
  const evidence = readEvidence(value.evidence)
  if (!evidence) return undefined
  return {
    observation: value.observation.trim(),
    context: value.context.trim(),
    recommendation: value.recommendation.trim(),
    evidence,
  }
}

function readEvidence(value: unknown): AnalyticsInsight['evidence'] | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  if (!('period' in value) || !('metric' in value) || !('current' in value)) return undefined
  if (typeof value.period !== 'string' || typeof value.metric !== 'string' || typeof value.current !== 'number') {
    return undefined
  }
  const evidence: AnalyticsInsight['evidence'] = {
    period: value.period,
    metric: value.metric,
    current: value.current,
  }
  if ('previous' in value && typeof value.previous === 'number') evidence.previous = value.previous
  if ('absolute' in value && typeof value.absolute === 'number') evidence.absolute = value.absolute
  if ('percent' in value) {
    if (value.percent === null) evidence.percent = null
    else if (typeof value.percent === 'number') evidence.percent = value.percent
  }
  return evidence
}
