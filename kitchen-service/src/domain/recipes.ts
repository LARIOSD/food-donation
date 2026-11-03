import type { Recipe } from './types.js'

export const RECIPES: Recipe[] = [
  { id: 'r1', name: 'Tomato Rice', items: [{ ingredient: 'tomato', quantity: 1 }, { ingredient: 'rice', quantity: 1 }] },
  { id: 'r2', name: 'Lemon Chicken', items: [{ ingredient: 'lemon', quantity: 1 }, { ingredient: 'chicken', quantity: 1 }] },
  { id: 'r3', name: 'Cheese Potato', items: [{ ingredient: 'cheese', quantity: 1 }, { ingredient: 'potato', quantity: 2 }] },
  { id: 'r4', name: 'Lettuce Onion Salad', items: [{ ingredient: 'lettuce', quantity: 1 }, { ingredient: 'onion', quantity: 1 }] },
  { id: 'r5', name: 'Meat with Ketchup', items: [{ ingredient: 'meat', quantity: 1 }, { ingredient: 'ketchup', quantity: 1 }] },
  { id: 'r6', name: 'Chicken Rice Bowl', items: [{ ingredient: 'chicken', quantity: 1 }, { ingredient: 'rice', quantity: 1 }, { ingredient: 'onion', quantity: 1 }] },
]
