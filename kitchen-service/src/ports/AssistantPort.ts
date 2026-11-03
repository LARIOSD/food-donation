export type AssistantRole = 'user' | 'model' | 'tool'

export type AssistantMessage = {
  role: AssistantRole
  text?: string
  toolCall?: AssistantToolCall
  toolResult?: AssistantToolResult
}

export type AssistantToolDeclaration = {
  name: string
  description: string
  parameters: {
    type: 'object'
    properties: Record<string, { type: string; description?: string }>
    required?: string[]
  }
}

export type AssistantToolCall = {
  id: string
  name: string
  args: Record<string, unknown>
}

export type AssistantToolResult = {
  id: string
  name: string
  response: unknown
}

export type AssistantCompletion =
  | { kind: 'text'; text: string }
  | { kind: 'toolCalls'; calls: AssistantToolCall[] }

export interface AssistantPort {
  complete(messages: AssistantMessage[], tools: AssistantToolDeclaration[]): Promise<AssistantCompletion>
}
