import { createServer, request, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CONFIG } from '../../../src/config.js'
import { handler } from '../../../src/lambda.js'
import { createRequestListener } from '../../../src/presentation/api/node-server.js'

const allowedOrigin = CONFIG.corsOrigins[0] ?? 'http://localhost:8080'
const blockedOrigin = 'https://evil.example'

let server: Server
let port = 0

beforeAll(async () => {
  server = createServer(createRequestListener())
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve())
  })
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new Error('expected TCP port')
  }
  port = address.port
})

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()))
  })
})

describe('node:http server', () => {
  it('responde health en el servidor local', async () => {
    const response = await send({ method: 'GET', path: '/health' })
    expect(response.status).toBe(200)
    expect(JSON.parse(response.body)).toEqual({ status: 'ok' })
  })

  it('permite solo el origen de CORS_ORIGINS', async () => {
    const allowed = await send({ method: 'GET', path: '/health', origin: allowedOrigin })
    const blocked = await send({ method: 'GET', path: '/health', origin: blockedOrigin })
    expect(allowed.acao).toBe(allowedOrigin)
    expect(allowed.acao).not.toBe('*')
    expect(blocked.acao).toBeUndefined()
  })

  it('responde el preflight solo con el origen permitido', async () => {
    const allowed = await send({ method: 'OPTIONS', path: '/orders', origin: allowedOrigin })
    const blocked = await send({ method: 'OPTIONS', path: '/orders', origin: blockedOrigin })
    expect(allowed.status).toBe(204)
    expect(allowed.acao).toBe(allowedOrigin)
    expect(blocked.acao).toBeUndefined()
  })

  it('rechaza count fuera de 1 al máximo configurado', async () => {
    const low = await send({ method: 'POST', path: '/orders', body: { count: 0 } })
    const high = await send({ method: 'POST', path: '/orders', body: { count: CONFIG.maxOrderCount + 1 } })
    expect(low.status).toBe(400)
    expect(high.status).toBe(400)
  })
})

describe('lambda HTTP API v2', () => {
  it('usa el mismo handler de health y la allowlist de CORS', async () => {
    const allowed = await handler({
      version: '2.0',
      rawPath: '/health',
      headers: { origin: allowedOrigin },
      requestContext: { http: { method: 'GET', path: '/health' } },
    })
    const blocked = await handler({
      version: '2.0',
      rawPath: '/health',
      headers: { origin: blockedOrigin },
      requestContext: { http: { method: 'GET', path: '/health' } },
    })
    expect(allowed.statusCode).toBe(200)
    expect(JSON.parse(allowed.body)).toEqual({ status: 'ok' })
    expect(headerValue(allowed.headers, 'access-control-allow-origin')).toBe(allowedOrigin)
    expect(headerValue(blocked.headers, 'access-control-allow-origin')).toBeUndefined()
  })

  it('rechaza Idempotency-Key fuera de 1 a 128 y no expone /assistant', async () => {
    const longKey = await handler({
      rawPath: '/orders',
      headers: { 'idempotency-key': 'k'.repeat(129) },
      body: JSON.stringify({ count: 1 }),
      requestContext: { http: { method: 'POST', path: '/orders' } },
    })
    const assistant = await handler({
      rawPath: '/assistant',
      body: JSON.stringify({ messages: [{ role: 'user', text: 'hola' }] }),
      requestContext: { http: { method: 'POST', path: '/assistant' } },
    })
    expect(longKey.statusCode).toBe(400)
    expect(assistant.statusCode).toBe(404)
  })
})

function headerValue(headers: Record<string, string>, name: string): string | undefined {
  return Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1]
}

function send(input: {
  method: string
  path: string
  origin?: string
  body?: unknown
}): Promise<{ status: number; body: string; acao: string | undefined }> {
  const raw = input.body === undefined ? '' : JSON.stringify(input.body)
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: '127.0.0.1',
      port,
      path: input.path,
      method: input.method,
      headers: {
        ...(input.origin ? { Origin: input.origin } : {}),
        ...(input.body === undefined ? {} : {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(raw),
        }),
      },
    }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        const acao = res.headers['access-control-allow-origin']
        resolve({
          status: res.statusCode ?? 0,
          body: Buffer.concat(chunks).toString('utf8'),
          acao: Array.isArray(acao) ? acao[0] : acao,
        })
      })
    })
    req.on('error', reject)
    if (raw) req.write(raw)
    req.end()
  })
}
