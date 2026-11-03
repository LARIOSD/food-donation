import Joi from 'joi';
import { VALID_INGREDIENTS } from '../../domain/types.js';
import {
  ALLOCATION_ITEM_TYPE,
  ALLOCATION_SK,
  INGREDIENT_PK_PATTERN,
  INVENTORY_ITEM_TYPE,
  ORDER_PK_PATTERN,
  PURCHASE_ITEM_TYPE,
  PURCHASE_SK_PATTERN,
  STOCK_SK,
} from '../inventoryKeys.js';

const plateItemSchema = Joi.object({
  ingredient: Joi.string().valid(...VALID_INGREDIENTS).required(),
  quantity: Joi.number().integer().positive().required(),
});

const storedPurchaseSchema = Joi.object({
  ingredient: Joi.string().valid(...VALID_INGREDIENTS).required(),
  quantity: Joi.number().integer().positive().required(),
  quantityBought: Joi.number().integer().positive().required(),
  at: Joi.string().isoDate().required(),
  suffix: Joi.string().min(1).required(),
});

export const purchaseItemSchema = Joi.object({
  PK: Joi.string().pattern(INGREDIENT_PK_PATTERN).required(),
  SK: Joi.string().pattern(PURCHASE_SK_PATTERN).required(),
  type: Joi.string().valid(PURCHASE_ITEM_TYPE).required(),
  ingredient: Joi.string().valid(...VALID_INGREDIENTS).required(),
  quantityRequested: Joi.number().integer().positive().required(),
  quantityBought: Joi.number().integer().positive().required(),
  at: Joi.string().isoDate().required(),
});

export const allocationItemSchema = Joi.object({
  PK: Joi.string().pattern(ORDER_PK_PATTERN).required(),
  SK: Joi.string().valid(ALLOCATION_SK).required(),
  type: Joi.string().valid(ALLOCATION_ITEM_TYPE).required(),
  orderId: Joi.string().min(1).required(),
  items: Joi.array().items(plateItemSchema).min(1).required(),
  purchases: Joi.array().items(storedPurchaseSchema).required(),
  at: Joi.string().isoDate().required(),
});

export const inventorySeedItemSchema = Joi.object({
  PK: Joi.string().pattern(INGREDIENT_PK_PATTERN).required(),
  SK: Joi.string().valid(STOCK_SK).required(),
  type: Joi.string().valid(INVENTORY_ITEM_TYPE).required(),
  ingredient: Joi.string().valid(...VALID_INGREDIENTS).required(),
  quantity: Joi.number().integer().min(0).required(),
  updatedAt: Joi.string().isoDate().required(),
  version: Joi.number().integer().positive().required(),
});
