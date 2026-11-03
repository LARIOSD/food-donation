import Joi from 'joi'
import { INGREDIENTS, ORDER_EVENT_TYPES, ORDER_STATUSES } from '../../domain/types.js'
import {
  EVENT_SK_PATTERN,
  IDEMPOTENCY_ITEM_TYPE,
  IDEMPOTENCY_PK_PATTERN,
  IDEMPOTENCY_SK,
  ORDER_EVENT_ITEM_TYPE,
  ORDER_ITEM_TYPE,
  ORDER_PK_PATTERN,
  ORDER_STATE_SK,
} from '../orderKeys.js'

const plateItemSchema = Joi.object({
  ingredient: Joi.string().valid(...INGREDIENTS).required(),
  quantity: Joi.number().integer().positive().required(),
})

export const orderItemSchema = Joi.object({
  PK: Joi.string().pattern(ORDER_PK_PATTERN).required(),
  SK: Joi.string().valid(ORDER_STATE_SK).required(),
  type: Joi.string().valid(ORDER_ITEM_TYPE).required(),
  orderId: Joi.string().min(1).required(),
  recipeId: Joi.string().min(1).required(),
  status: Joi.string().valid(...ORDER_STATUSES).required(),
  error: Joi.string().allow(null).required(),
  createdAt: Joi.string().isoDate().required(),
  updatedAt: Joi.string().isoDate().required(),
})

export const orderUpdateSchema = Joi.object({
  status: Joi.string().valid(...ORDER_STATUSES).required(),
  error: Joi.string().allow(null).required(),
  updatedAt: Joi.string().isoDate().required(),
})

export const orderEventItemSchema = Joi.object({
  PK: Joi.string().pattern(ORDER_PK_PATTERN).required(),
  SK: Joi.string().pattern(EVENT_SK_PATTERN).required(),
  type: Joi.string().valid(ORDER_EVENT_ITEM_TYPE).required(),
  orderId: Joi.string().min(1).required(),
  at: Joi.string().isoDate().required(),
  eventType: Joi.string().valid(...ORDER_EVENT_TYPES).required(),
  data: Joi.alternatives().try(
    Joi.valid(null),
    Joi.object({
      items: Joi.array().items(plateItemSchema),
      ingredient: Joi.string().valid(...INGREDIENTS),
      quantityBought: Joi.number().integer().min(0),
      error: Joi.string(),
      reason: Joi.string(),
    }),
  ).required(),
})

export const idempotencyItemSchema = Joi.object({
  PK: Joi.string().pattern(IDEMPOTENCY_PK_PATTERN).required(),
  SK: Joi.string().valid(IDEMPOTENCY_SK).required(),
  type: Joi.string().valid(IDEMPOTENCY_ITEM_TYPE).required(),
  idempotencyKey: Joi.string().min(1).max(128).required(),
  count: Joi.number().integer().positive().required(),
  orderIds: Joi.array().items(Joi.string().min(1)).required(),
  enqueuedOrderIds: Joi.array().items(Joi.string().min(1)).required(),
  createdAt: Joi.string().isoDate().required(),
  updatedAt: Joi.string().isoDate().required(),
})
