export type HttpRequest = {
  method: string
  path: string
  params: Record<string, string>
  query: Record<string, unknown>
  headers: Record<string, string | undefined>
  body: unknown
  header(name: string): string | undefined
  on(event: 'close', listener: () => void): void
}

export type HttpResponse = {
  readonly statusCode: number
  readonly headersSent: boolean
  status(code: number): HttpResponse
  setHeader(name: string, value: string): void
  json(body: unknown): void
  write(chunk: string): void
  end(chunk?: string): void
  flushHeaders(): void
}

export type BufferedHttpResponse = HttpResponse & {
  readonly ended: boolean
  snapshot(): { statusCode: number; headers: Record<string, string>; body: string }
}

export function validatedBody<T>(body: unknown): T {
  return body as T
}

export function readHeader(headers: Record<string, string | undefined>, name: string): string | undefined {
  return headers[name.toLowerCase()]
}

export function normalizeHeaders(headers: Record<string, string | string[] | undefined>): Record<string, string | undefined> {
  const normalized: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(headers)) {
    if (Array.isArray(value)) normalized[key.toLowerCase()] = value.join(', ')
    else if (typeof value === 'string') normalized[key.toLowerCase()] = value
  }
  return normalized
}

export function queryFromSearch(searchParams: URLSearchParams): Record<string, unknown> {
  const query: Record<string, unknown> = {}
  for (const [key, value] of searchParams) query[key] = value
  return query
}

export function parseJsonBody(raw: string): { ok: true; value: unknown } | { ok: false } {
  if (raw.trim() === '') return { ok: true, value: {} }
  try {
    return { ok: true, value: parseJson(raw) }
  } catch {
    return { ok: false }
  }
}

export function createHttpRequest(input: {
  method: string
  path: string
  query: Record<string, unknown>
  body: unknown
  headers: Record<string, string | undefined>
  onClose: (listener: () => void) => void
}): HttpRequest {
  return {
    method: input.method,
    path: input.path,
    params: {},
    query: input.query,
    headers: input.headers,
    body: input.body,
    header(name: string): string | undefined {
      return readHeader(input.headers, name)
    },
    on(event: 'close', listener: () => void): void {
      if (event === 'close') input.onClose(listener)
    },
  }
}

export function createBufferedResponse(): BufferedHttpResponse {
  let statusCode = 200
  let headersSent = false
  let ended = false
  let body = ''
  const headers: Record<string, string> = {}

  const response: BufferedHttpResponse = {
    get statusCode() {
      return statusCode
    },
    get headersSent() {
      return headersSent
    },
    get ended() {
      return ended
    },
    status(code: number): BufferedHttpResponse {
      statusCode = code
      return response
    },
    setHeader(name: string, value: string): void {
      headers[name] = value
    },
    flushHeaders(): void {
      headersSent = true
    },
    write(chunk: string): void {
      if (ended) return
      headersSent = true
      body += chunk
    },
    end(chunk?: string): void {
      if (ended) return
      if (chunk !== undefined) body += chunk
      headersSent = true
      ended = true
    },
    json(payload: unknown): void {
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      response.end(JSON.stringify(payload))
    },
    snapshot(): { statusCode: number; headers: Record<string, string>; body: string } {
      return { statusCode, headers: { ...headers }, body }
    },
  }
  return response
}

function parseJson(raw: string): unknown {
  return JSON.parse(raw)
}
