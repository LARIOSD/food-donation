export const VALID_INGREDIENTS = [
  'tomato',
  'lemon',
  'potato',
  'rice',
  'ketchup',
  'lettuce',
  'onion',
  'cheese',
  'meat',
  'chicken',
] as const;

export type IngredientName = (typeof VALID_INGREDIENTS)[number];

export type Inventory = Record<IngredientName, number>;

const INGREDIENT_SET = new Set<string>(VALID_INGREDIENTS);

export function isIngredient(value: unknown): value is IngredientName {
  return typeof value === 'string' && INGREDIENT_SET.has(value);
}

export function emptyInventory(initial = 0): Inventory {
  return {
    tomato: initial,
    lemon: initial,
    potato: initial,
    rice: initial,
    ketchup: initial,
    lettuce: initial,
    onion: initial,
    cheese: initial,
    meat: initial,
    chicken: initial,
  };
}

export type PlateItem = {
  ingredient: IngredientName;
  quantity: number;
};

export type PurchaseRecord = {
  ingredient: IngredientName;
  quantity: number;
  quantityBought: number;
  at: string;
  suffix: string;
};

export type AllocateSuccess = {
  ok: true;
  allocated: PlateItem[];
  purchases: PurchaseRecord[];
};

export type AllocateFailure = {
  ok: false;
  missing: IngredientName[];
};

export type AllocateResult = AllocateSuccess | AllocateFailure;
