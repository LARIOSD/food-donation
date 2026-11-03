export type RealtimeEnvelope = {
  id: string
  detailType: string
  detail: Record<string, unknown>
}

export type EventBridgeNotification = {
  id?: string
  'detail-type'?: string
  detail?: unknown
}

export function envelopeFromEvent(event: EventBridgeNotification): RealtimeEnvelope | undefined {
  const detailType = event['detail-type']
  if (!detailType) return undefined
  const detail = readDetail(event.detail)
  const id = typeof detail.id === 'string' ? detail.id : event.id
  if (!id) return undefined
  return { id, detailType, detail }
}

export async function fanOut(input: {
  envelope: RealtimeEnvelope
  connectionIds: readonly string[]
  post: (connectionId: string, body: string) => Promise<void>
  remove: (connectionId: string) => Promise<void>
  onPostError?: (connectionId: string, error: unknown) => void
}): Promise<void> {
  const body = JSON.stringify(input.envelope)
  await Promise.all(input.connectionIds.map(async (connectionId) => {
    try {
      await input.post(connectionId, body)
    } catch (error: unknown) {
      if (isGone(error)) {
        await input.remove(connectionId)
        return
      }
      input.onPostError?.(connectionId, error)
    }
  }))
}

export function isGone(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  if ('name' in error && error.name === 'GoneException') return true
  const metadata = '$metadata' in error ? error.$metadata : undefined
  if (typeof metadata !== 'object' || metadata === null || !('httpStatusCode' in metadata)) return false
  return metadata.httpStatusCode === 410
}

function readDetail(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      return readDetail(JSON.parse(value) as unknown)
    } catch {
      return {}
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const detail: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) detail[key] = item
  return detail
}
