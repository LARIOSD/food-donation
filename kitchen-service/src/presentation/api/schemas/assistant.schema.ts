import Joi from 'joi'
import { ANALYTICS_MAX_RANGE_MS } from '../../../domain/analytics.js'
import { CONFIG } from '../../../config.js'
import type { HttpRequestSchema } from '../middleware/validate-request.js'

function validateRange(value: { from: string; to: string }, helpers: Joi.CustomHelpers) {
  if (value.to < value.from) {
    return helpers.error('any.invalid')
  }
  if (Date.parse(value.to) - Date.parse(value.from) > ANALYTICS_MAX_RANGE_MS) {
    return helpers.error('any.invalid')
  }
  return value
}

const analyticsInsightsSchema = Joi.object({
  from: Joi.string().isoDate().required(),
  to: Joi.string().isoDate().required(),
}).custom(validateRange).messages({
  'any.invalid': '"to" must be within 90 days after "from"',
})

export const assistantSchema = Joi.object({
  messages: Joi.array().items(
    Joi.object({
      role: Joi.string().valid('user', 'model').required(),
      text: Joi.string().min(1).max(4000).required(),
    }),
  ).min(1).max(40).optional(),
  confirm: Joi.object({
    count: Joi.number().integer().min(1).max(CONFIG.maxOrderCount).required(),
  }).optional(),
  preview: Joi.object({
    count: Joi.number().integer().min(1).max(CONFIG.maxOrderCount).required(),
  }).optional(),
  report: Joi.boolean().valid(true).optional(),
  analyticsInsights: analyticsInsightsSchema.optional(),
}).xor('messages', 'confirm', 'preview', 'report', 'analyticsInsights')

export type AssistantBody = {
  messages?: Array<{ role: 'user' | 'model'; text: string }>
  confirm?: { count: number }
  preview?: { count: number }
  report?: true
  analyticsInsights?: { from: string; to: string }
}

export const assistantRequestSchema: HttpRequestSchema = {
  params: Joi.object({}),
  query: Joi.object({}),
  body: assistantSchema,
}
