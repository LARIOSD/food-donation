import Joi from 'joi';
import { isIngredient, VALID_INGREDIENTS, type PlateItem } from '../../../domain/types.js';

export const allocateSchema = Joi.object({
  orderId: Joi.string().trim().min(1).required(),
  items: Joi.array()
    .items(
      Joi.object({
        ingredient: Joi.string()
          .valid(...VALID_INGREDIENTS)
          .required(),
        quantity: Joi.number().integer().positive().max(20).required(),
      }),
    )
    .min(1)
    .required(),
});

export type AllocateBody = {
  orderId: string;
  items: PlateItem[];
};

export function isAllocateBody(value: unknown): value is AllocateBody {
  if (typeof value !== 'object' || value === null || !('orderId' in value) || !('items' in value)) return false;
  if (typeof value.orderId !== 'string' || value.orderId.length === 0 || !Array.isArray(value.items)) return false;
  return value.items.every((item: unknown) => {
    if (typeof item !== 'object' || item === null || !('ingredient' in item) || !('quantity' in item)) return false;
    return isIngredient(item.ingredient)
      && typeof item.quantity === 'number'
      && Number.isInteger(item.quantity)
      && item.quantity >= 1
      && item.quantity <= 20;
  });
}
