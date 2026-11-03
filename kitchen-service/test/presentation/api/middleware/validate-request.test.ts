import { describe, expect, it } from 'vitest'
import Joi from 'joi'
import type { HttpRequest } from '../../../../src/presentation/api/http.js'
import { validateRequest } from '../../../../src/presentation/api/middleware/validate-request.js'

function request(parts: { params?: Record<string, string>; query?: Record<string, unknown>; body?: unknown }): HttpRequest {
  return {
    method: 'POST',
    path: '/orders',
    params: parts.params ?? {},
    query: parts.query ?? {},
    headers: {},
    body: parts.body ?? {},
    header() {
      return undefined
    },
    on() {
      return undefined
    },
  }
}

describe('validateRequest', () => {
  it('responde 400 si el body no cumple el schema', () => {
    const req = request({ body: { count: 0 } })
    const failure = validateRequest({
      params: Joi.object({}),
      query: Joi.object({}),
      body: Joi.object({ count: Joi.number().integer().min(1).required() }),
    }, req)

    expect(failure?.statusCode).toBe(400)
    expect(failure?.body).toEqual({ error: expect.any(String) })
  })

  it('responde 400 si el param no cumple el schema', () => {
    const req = request({ params: { id: '   ' } })
    const failure = validateRequest({
      params: Joi.object({ id: Joi.string().trim().min(1).required() }),
      query: Joi.object({}),
    }, req)

    expect(failure?.statusCode).toBe(400)
  })

  it('responde 400 si la query no cumple un campo declarado', () => {
    const req = request({ query: { page: '0' } })
    const failure = validateRequest({
      params: Joi.object({}),
      query: Joi.object({ page: Joi.number().integer().min(1).required() }),
    }, req)

    expect(failure?.statusCode).toBe(400)
  })

  it('escribe valores saneados cuando la petición es válida', () => {
    const req = request({
      params: { id: ' ord-1 ' },
      query: { extra: '1' },
      body: { count: 3, noise: true },
    })
    const failure = validateRequest({
      params: Joi.object({ id: Joi.string().trim().min(1).required() }),
      query: Joi.object({}),
      body: Joi.object({ count: Joi.number().integer().min(1).required() }),
    }, req)

    expect(failure).toBeUndefined()
    expect(req.params).toEqual({ id: 'ord-1' })
    expect(req.query).toEqual({})
    expect(req.body).toEqual({ count: 3 })
  })
})
