import type { ObjectSchema } from 'joi'
import type { HttpRequest } from '../http.js'

export type HttpRequestSchema = {
  params: ObjectSchema
  query: ObjectSchema
  headers?: ObjectSchema
  body?: ObjectSchema
}

export type RequestValidationFailure = {
  statusCode: 400
  body: { error: string }
}

const options = { abortEarly: false, stripUnknown: true } as const

export function validateRequest(schema: HttpRequestSchema, req: HttpRequest): RequestValidationFailure | undefined {
  const paramsResult = schema.params.validate(req.params, options)
  if (paramsResult.error) return failure(paramsResult.error.message)
  req.params = readStringRecord(unknownValue(paramsResult.value))

  const queryResult = schema.query.validate(req.query, options)
  if (queryResult.error) return failure(queryResult.error.message)
  req.query = readRecord(unknownValue(queryResult.value))

  if (schema.headers) {
    const headersResult = schema.headers.validate(req.headers, options)
    if (headersResult.error) return failure(headersResult.error.message)
  }

  if (schema.body) {
    const bodyResult = schema.body.validate(req.body, options)
    if (bodyResult.error) return failure(bodyResult.error.message)
    req.body = unknownValue(bodyResult.value)
  }

  return undefined
}

function failure(message: string): RequestValidationFailure {
  return { statusCode: 400, body: { error: message } }
}

function unknownValue(value: unknown): unknown {
  return value
}

function readRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {}
  const record: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) record[key] = item
  return record
}

function readStringRecord(value: unknown): Record<string, string> {
  const record = readRecord(value)
  const params: Record<string, string> = {}
  for (const [key, item] of Object.entries(record)) {
    if (typeof item === 'string') params[key] = item
  }
  return params
}
