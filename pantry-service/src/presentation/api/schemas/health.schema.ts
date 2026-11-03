import Joi from 'joi';
import type { HttpRequestSchema } from '../middleware/validate-request.js';

export const healthRequestSchema: HttpRequestSchema = {
  params: Joi.object({}),
  query: Joi.object({}),
};
