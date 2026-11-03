export const INGREDIENT_PK_PREFIX = 'ING#';
export const PURCHASE_SK_PREFIX = 'PURCHASE#';
export const ORDER_PK_PREFIX = 'ORDER#';
export const STOCK_SK = 'STOCK';
export const ALLOCATION_SK = 'ALLOCATION';
export const CLAIM_SK = 'CLAIM';
export const PURCHASE_ITEM_TYPE = 'Purchase';
export const INVENTORY_ITEM_TYPE = 'Inventory';
export const ALLOCATION_ITEM_TYPE = 'Allocation';
export const CLAIM_ITEM_TYPE = 'Claim';
export const PURCHASES_BY_AT_INDEX = 'purchases-by-at';

export const INGREDIENT_PK_PATTERN = new RegExp(`^${INGREDIENT_PK_PREFIX}.+`);
export const PURCHASE_SK_PATTERN = new RegExp(`^${PURCHASE_SK_PREFIX}.+`);
export const ORDER_PK_PATTERN = new RegExp(`^${ORDER_PK_PREFIX}.+`);

export function ingredientKey(ingredient: string): string {
  return `${INGREDIENT_PK_PREFIX}${ingredient}`;
}

export function purchaseKey(at: string, suffix: string): string {
  return `${PURCHASE_SK_PREFIX}${at}#${suffix}`;
}

export function orderKey(orderId: string): string {
  return `${ORDER_PK_PREFIX}${orderId}`;
}
