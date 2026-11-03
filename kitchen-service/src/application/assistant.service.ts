import {
  assistantProposalText,
  claimsFalseOrderCreation,
  evaluateAssistantScope,
  hasOffTopicSignal,
} from '../domain/assistantScope.js'
import {
  ASSISTANT_OUT_OF_SCOPE,
  ASSISTANT_UNAVAILABLE,
  assistantOverLimit,
} from '../domain/messages.js'
import type { Recipe } from '../domain/types.js'
import { IntegrationError } from '../errors.js'
import type {
  AssistantMessage,
  AssistantPort,
  AssistantToolCall,
} from '../ports/AssistantPort.js'
import type { JourneyDocsPort } from '../ports/JourneyDocsPort.js'
import type { OrderEventsRepo, OrdersRepo } from '../ports/OrdersRepo.js'
import type { PantryPort } from '../ports/PantryPort.js'
import { ASSISTANT_TOOLS, runAssistantTool } from './assistant-tools.js'

const MAX_TURNS = 4

export type ChatMessage = {
  role: 'user' | 'model'
  text: string
}

export type AssistantReply = {
  available: true
  text: string
  pendingAction?: { count: number }
}

export async function runAssistant(input: {
  messages: ChatMessage[]
  assistant: AssistantPort
  orders: OrdersRepo
  events: OrderEventsRepo
  pantry: PantryPort
  recipes: Recipe[]
  maxOrderCount: number
  docs?: JourneyDocsPort
}): Promise<AssistantReply> {
  const lastUser = [...input.messages].reverse().find((message) => message.role === 'user')
  if (lastUser) {
    const scope = evaluateAssistantScope(lastUser.text, input.maxOrderCount)
    if (!scope.ok) {
      return {
        available: true,
        text: scope.reason === 'over_limit'
          ? assistantOverLimit(input.maxOrderCount)
          : ASSISTANT_OUT_OF_SCOPE,
      }
    }
  }

  const history: AssistantMessage[] = filterHistoryForModel(input.messages, input.maxOrderCount)
  let pendingAction: { count: number } | undefined

  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    let completion
    try {
      completion = await input.assistant.complete(history, ASSISTANT_TOOLS)
    } catch (error: unknown) {
      if (error instanceof IntegrationError) throw error
      throw new IntegrationError(ASSISTANT_UNAVAILABLE)
    }

    if (completion.kind === 'text') {
      const guarded = guardAssistantReply(
        completion.text || 'Listo.',
        pendingAction,
        input.maxOrderCount,
      )
      if (guarded.kind === 'out_of_scope') {
        return { available: true, text: ASSISTANT_OUT_OF_SCOPE }
      }
      return {
        available: true,
        text: guarded.text,
        pendingAction,
      }
    }

    for (const call of completion.calls) {
      history.push({ role: 'model', toolCall: call })
      const response = call.name === 'proposeOrders' && pendingAction !== undefined
        ? { error: 'Solo se permite un lote por pregunta' }
        : await runAssistantTool(call.name, call.args, {
          orders: input.orders,
          events: input.events,
          pantry: input.pantry,
          recipes: input.recipes,
          maxOrderCount: input.maxOrderCount,
          docs: input.docs,
        })
      history.push({
        role: 'tool',
        toolResult: { id: call.id, name: call.name, response },
      })
      const proposed = readProposedCount(call, response)
      if (proposed !== undefined && pendingAction === undefined) {
        pendingAction = { count: proposed }
      }
    }
  }

  return {
    available: true,
    text: 'Necesito que confirmes o me digas algo más.',
    pendingAction,
  }
}

export function filterHistoryForModel(
  messages: ChatMessage[],
  maxOrderCount: number,
): AssistantMessage[] {
  const filtered: AssistantMessage[] = []
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]
    if (message === undefined) continue

    if (message.role === 'user') {
      const scope = evaluateAssistantScope(message.text, maxOrderCount)
      if (!scope.ok && scope.reason === 'out_of_scope') {
        const next = messages[index + 1]
        if (next?.role === 'model') index += 1
        continue
      }
      filtered.push({ role: 'user', text: message.text })
      continue
    }

    if (hasOffTopicSignal(message.text)) continue
    filtered.push({ role: 'model', text: message.text })
  }
  return filtered
}

type GuardedReply =
  | { kind: 'ok'; text: string }
  | { kind: 'out_of_scope' }

function guardAssistantReply(
  text: string,
  pendingAction: { count: number } | undefined,
  maxOrderCount: number,
): GuardedReply {
  if (hasOffTopicSignal(text)) return { kind: 'out_of_scope' }
  if (!claimsFalseOrderCreation(text)) return { kind: 'ok', text }
  if (pendingAction) return { kind: 'ok', text: assistantProposalText(pendingAction.count) }
  return { kind: 'ok', text: assistantOverLimit(maxOrderCount) }
}

function readProposedCount(call: AssistantToolCall, response: unknown): number | undefined {
  if (call.name !== 'proposeOrders') return undefined
  if (typeof response !== 'object' || response === null || !('count' in response)) return undefined
  return typeof response.count === 'number' ? response.count : undefined
}
