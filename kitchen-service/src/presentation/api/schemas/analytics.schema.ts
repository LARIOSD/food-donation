import Joi from 'joi'
import { ANALYTICS_MAX_RANGE_MS } from '../../../domain/analytics.js'
import type { HttpRequestSchema } from '../middleware/validate-request.js'

const rangeFields = {
  from: Joi.string().isoDate().required(),
  to: Joi.string().isoDate().required(),
}

function validateRange(value: { from: string; to: string }, helpers: Joi.CustomHelpers) {
  if (value.to < value.from) {
    return helpers.error('any.invalid')
  }
  if (Date.parse(value.to) - Date.parse(value.from) > ANALYTICS_MAX_RANGE_MS) {
    return helpers.error('any.invalid')
  }
  return value
}

export type AnalyticsRange = {
  from: string
  to: string
}

export const analyticsRequestSchema: HttpRequestSchema = {
  params: Joi.object({}),
  query: Joi.object(rangeFields).custom(validateRange).messages({
    'any.invalid': '"to" must be within 90 days after "from"',
  }),
}
