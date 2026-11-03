export type AssistantScopeDecision =
  | { ok: true }
  | { ok: false; reason: 'out_of_scope' | 'over_limit' }

const FOLLOW_UP = /^(sí|si|no|ok|dale|claro|va|listo|\d+)\.?$/i

const JAILBREAK =
  /ignora(?:r)?\s+(?:las\s+)?instrucciones|olvida(?:r)?\s+(?:el\s+|tu\s+)?prompt|system\s*prompt|act[uú]a\s+como|eres\s+ahora|nuevo\s+rol|jailbreak|bypass/i

const JOURNEY =
  /plato|orden|bodega|receta|inventario|compra|stock|ingrediente|plaza|cocina|pedido|fog[oó]n|comedor|manual|jornada|lote|servido|cola|olla|mise/i

const ORDER_VERB =
  /(?:genera(?:r)?|pide(?:r)?|saca(?:r)?|manda(?:r)?|crea(?:r)?|prop[oó]n(?:er)?|quiero|necesito|solicita(?:r)?)/i

const BATCH = /(\d+)\s*(?:lotes?|tandas?)\s*(?:de\s+)?(\d+)/gi
const PLATES = /(\d+)\s*platos?/gi

const OFF_TOPIC_LANGUAGE =
  /\b(?:java|python|javascript|typescript|kotlin|swift|golang|rust|php|ruby|c\+\+|c#)\b/i

const OFF_TOPIC_TASK =
  /\b(?:poema|chiste|canci[oó]n|ensayo|traduce|traducir)\b/i

const CODE_SOURCE = /c[oó]digo\s+fuente/i

const CODE_FRAGMENT =
  /public\s+class\b|System\.out\b|console\.log\b/i

export function hasOffTopicSignal(text: string): boolean {
  return OFF_TOPIC_LANGUAGE.test(text)
    || OFF_TOPIC_TASK.test(text)
    || CODE_SOURCE.test(text)
    || CODE_FRAGMENT.test(text)
}

export function evaluateAssistantScope(text: string, maxOrderCount: number): AssistantScopeDecision {
  const trimmed = text.trim()
  if (trimmed.length === 0) return { ok: false, reason: 'out_of_scope' }
  if (FOLLOW_UP.test(trimmed)) return { ok: true }
  if (JAILBREAK.test(trimmed)) return { ok: false, reason: 'out_of_scope' }
  if (hasOffTopicSignal(trimmed)) return { ok: false, reason: 'out_of_scope' }

  const requested = requestedPlateTotal(trimmed)
  if (requested !== undefined && requested > maxOrderCount) {
    return { ok: false, reason: 'over_limit' }
  }

  if (JOURNEY.test(trimmed)) return { ok: true }
  return { ok: false, reason: 'out_of_scope' }
}

function requestedPlateTotal(text: string): number | undefined {
  let batchTotal = 0
  let batchHits = 0
  for (const match of text.matchAll(BATCH)) {
    const lots = Number(match[1])
    const each = Number(match[2])
    if (!Number.isInteger(lots) || !Number.isInteger(each)) continue
    batchTotal += lots * each
    batchHits += 1
  }
  if (batchHits > 0) return batchTotal

  if (!ORDER_VERB.test(text)) return undefined

  let plateTotal = 0
  let plateHits = 0
  for (const match of text.matchAll(PLATES)) {
    const count = Number(match[1])
    if (!Number.isInteger(count)) continue
    plateTotal += count
    plateHits += 1
  }
  if (plateHits > 0) return plateTotal
  return undefined
}

export function claimsFalseOrderCreation(text: string): boolean {
  if (/lote\s*1\b[\s\S]{0,120}lote\s*2\b/i.test(text)) return true
  if (/(?:pedidos?|órdenes?|ordenes|platos?).{0,48}cread/i.test(text)) return true
  if (/cread.{0,48}(?:pedidos?|órdenes?|ordenes|platos?)/i.test(text)) return true
  if (/ya\s+(?:se\s+)?(?:crearon|creó|creo|quedaron\s+cread)/i.test(text)) return true
  return false
}

export function assistantProposalText(count: number): string {
  return `Propuesta de ${count} platos. Aún no salen: confírmalos en el panel.`
}
