import Joi from 'joi'
import type { HttpRequestSchema } from '../middleware/validate-request.js'

export const orderIdRequestSchema: HttpRequestSchema = {
  params: Joi.object({
    id: Joi.string().trim().min(1).required(),
  }),
  query: Joi.object({}),
}
