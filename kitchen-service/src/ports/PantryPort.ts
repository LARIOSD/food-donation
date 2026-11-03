import type { IngredientName, Recipe } from '../domain/types.js'

export type PantryPurchase = {
  ingredient: IngredientName
  quantity: number
  quantityBought: number
  at: string
}

export type AllocateResponse =
  | { ok: true; allocated: Recipe['items']; purchases: PantryPurchase[] }
  | { ok: false; missing: IngredientName[] }

export type PantryInventory = Record<string, number>

export interface PantryPort {
  allocate(orderId: string, items: Recipe['items']): Promise<AllocateResponse>
  getInventory(): Promise<PantryInventory>
  getPurchases(): Promise<PantryPurchase[]>
  getPurchasesBetween(from: string, to: string): Promise<PantryPurchase[]>
}
