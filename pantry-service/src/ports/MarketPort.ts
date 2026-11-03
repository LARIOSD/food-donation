import type { IngredientName } from '../domain/types.js';

export interface MarketPort {
  buy(ingredient: IngredientName): Promise<number>; // quantity sold
}


