import { createServer, type IncomingMessage, type RequestListener, type ServerResponse } from 'node:http'
import { logError } from '../../errors.js'
import { createHttpRequest, normalizeHeaders, parseJsonBody, queryFromSearch, readHeader, type HttpResponse } from './http.js'
import { handleAssistantHttp } from './assistant-http.js'
import { applyCors, handleHttp, respondInvalidJson } from './server.js'

export function createRequestListener(): RequestListener {
  return (req, res) => {
    void handleNodeRequest(req, res)
  }
}

export function startHttpServer(port: number): ReturnType<typeof createServer> {
  const server = createServer(createRequestListener())
  server.listen(port, () => {
    console.log(`Kitchen service listening on :${port}`)
  })
  return server
}

export async function handleNodeRequest(nodeReq: IncomingMessage, nodeRes: ServerResponse): Promise<void> {
  const res = createNodeHttpResponse(nodeRes)
  let origin: string | undefined
  try {
    const url = new URL(nodeReq.url ?? '/', 'http://127.0.0.1')
    const headers = normalizeHeaders(nodeReq.headers)
    origin = readHeader(headers, 'origin')
    const raw = await readRawBody(nodeReq)
    const parsed = parseJsonBody(raw)
    if (!parsed.ok) {
      respondInvalidJson(origin, res)
      return
    }
    const closes: Array<() => void> = []
    nodeReq.on('close', () => {
      for (const listener of closes) listener()
    })
    const httpReq = createHttpRequest({
      method: (nodeReq.method ?? 'GET').toUpperCase(),
      path: url.pathname,
      query: queryFromSearch(url.searchParams),
      body: parsed.value,
      headers,
      onClose(listener: () => void): void {
        closes.push(listener)
      },
    })
    if (url.pathname === '/assistant' || url.pathname === '/assistant/') {
      await handleAssistantHttp(httpReq, res)
    } else {
      await handleHttp(httpReq, res)
    }
  } catch (error: unknown) {
    logError(error)
    if (res.headersSent) {
      res.end()
      return
    }
    applyCors(origin, res, false)
    res.status(500).json({ error: 'Error interno' })
  }
}

function createNodeHttpResponse(nodeRes: ServerResponse): HttpResponse {
  let statusCode = 200
  let headersSent = false
  let ended = false
  const pending = new Map<string, string>()

  const sendHeaders = (): void => {
    if (headersSent) return
    headersSent = true
    nodeRes.statusCode = statusCode
    for (const [name, value] of pending) nodeRes.setHeader(name, value)
  }

  const response: HttpResponse = {
    get statusCode() {
      return statusCode
    },
    get headersSent() {
      return headersSent || nodeRes.headersSent
    },
    status(code: number): HttpResponse {
      statusCode = code
      return response
    },
    setHeader(name: string, value: string): void {
      pending.set(name, value)
      if (headersSent) nodeRes.setHeader(name, value)
    },
    flushHeaders(): void {
      sendHeaders()
      nodeRes.flushHeaders()
    },
    write(chunk: string): void {
      if (ended) return
      sendHeaders()
      nodeRes.write(chunk)
    },
    end(chunk?: string): void {
      if (ended) return
      ended = true
      sendHeaders()
      if (chunk !== undefined) nodeRes.end(chunk)
      else nodeRes.end()
    },
    json(payload: unknown): void {
      response.setHeader('Content-Type', 'application/json; charset=utf-8')
      response.end(JSON.stringify(payload))
    },
  }
  return response
}

const MAX_BODY_BYTES = 1_048_576

async function readRawBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
    size += buffer.byteLength
    if (size > MAX_BODY_BYTES) {
      throw new Error('Request body too large')
    }
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}
