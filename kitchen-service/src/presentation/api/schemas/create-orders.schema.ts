import Joi from 'joi'
import { CONFIG } from '../../../config.js'
import type { HttpRequestSchema } from '../middleware/validate-request.js'

export const createOrdersSchema = Joi.object({
  count: Joi.number().integer().min(1).max(CONFIG.maxOrderCount).required(),
})

export type CreateOrdersBody = {
  count: number
}

export const createOrdersRequestSchema: HttpRequestSchema = {
  params: Joi.object({}),
  query: Joi.object({}),
  headers: Joi.object({
    'idempotency-key': Joi.string().trim().min(1).max(128),
  }).unknown(true),
  body: createOrdersSchema,
}
