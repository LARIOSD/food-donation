import Joi from 'joi';
import type { HttpRequestSchema } from '../middleware/validate-request.js';

export type PurchasesQuery = {
  from?: string;
  to?: string;
};

export const purchasesRequestSchema: HttpRequestSchema = {
  params: Joi.object({}),
  query: Joi.object({
    from: Joi.string().isoDate(),
    to: Joi.string().isoDate(),
  }).and('from', 'to').custom((value, helpers) => {
    if (value.from !== undefined && value.to !== undefined && value.to < value.from) {
      return helpers.error('any.invalid');
    }
    return value;
  }).messages({
    'any.invalid': '"to" must be greater than or equal to "from"',
  }),
};
