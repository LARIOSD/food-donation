import { createBufferedResponse, createHttpRequest, normalizeHeaders, parseJsonBody, queryFromSearch, readHeader } from '../api/http.js'
import { handleAssistantHttp } from '../api/assistant-http.js'
import { respondInvalidJson } from '../api/server.js'

export type ApiGatewayHttpV2Event = {
  rawPath?: string
  rawQueryString?: string
  headers?: Record<string, string | undefined>
  body?: string | null
  isBase64Encoded?: boolean
  requestContext?: {
    http?: {
      method?: string
      path?: string
    }
  }
}

export async function handler(event: ApiGatewayHttpV2Event): Promise<{ statusCode: number; headers: Record<string, string>; body: string }> {
  const headers = normalizeHeaders(event.headers ?? {})
  const origin = readHeader(headers, 'origin')
  const res = createBufferedResponse()
  const raw = !event.body
    ? ''
    : event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
  const parsed = parseJsonBody(raw)
  if (!parsed.ok) {
    respondInvalidJson(origin, res)
    const snapshot = res.snapshot()
    return { statusCode: snapshot.statusCode, headers: snapshot.headers, body: snapshot.body }
  }
  const path = event.requestContext?.http?.path ?? event.rawPath ?? '/'
  const req = createHttpRequest({
    method: (event.requestContext?.http?.method ?? 'POST').toUpperCase(),
    path,
    query: queryFromSearch(new URLSearchParams(event.rawQueryString ?? '')),
    body: parsed.value,
    headers,
    onClose() {
      return undefined
    },
  })
  await handleAssistantHttp(req, res)
  if (!res.ended) res.end()
  const snapshot = res.snapshot()
  return { statusCode: snapshot.statusCode, headers: snapshot.headers, body: snapshot.body }
}
