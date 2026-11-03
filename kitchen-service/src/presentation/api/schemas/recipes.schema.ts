import Joi from 'joi'
import type { HttpRequestSchema } from '../middleware/validate-request.js'

export const recipesRequestSchema: HttpRequestSchema = {
  params: Joi.object({}),
  query: Joi.object({}),
}
