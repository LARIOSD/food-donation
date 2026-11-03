export const INGREDIENTS = [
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
] as const

export type IngredientName = (typeof INGREDIENTS)[number]

export const ORDER_STATUS = {
  queued: 'queued',
  preparing: 'preparing',
  delivered: 'delivered',
  failed: 'failed',
} as const

export const ORDER_STATUSES = [
  ORDER_STATUS.queued,
  ORDER_STATUS.preparing,
  ORDER_STATUS.delivered,
  ORDER_STATUS.failed,
] as const

export type OrderStatus = (typeof ORDER_STATUSES)[number]

export const ORDER_EVENT = {
  queued: ORDER_STATUS.queued,
  preparing: ORDER_STATUS.preparing,
  allocated: 'allocated',
  purchased: 'purchased',
  delivered: ORDER_STATUS.delivered,
  failed: ORDER_STATUS.failed,
} as const

export const ORDER_EVENT_TYPES = [
  ORDER_EVENT.queued,
  ORDER_EVENT.preparing,
  ORDER_EVENT.allocated,
  ORDER_EVENT.purchased,
  ORDER_EVENT.delivered,
  ORDER_EVENT.failed,
] as const

export type OrderEventType = (typeof ORDER_EVENT_TYPES)[number]

const INGREDIENT_SET = new Set<string>(INGREDIENTS)
const ORDER_STATUS_SET = new Set<string>(ORDER_STATUSES)
const ORDER_EVENT_TYPE_SET = new Set<string>(ORDER_EVENT_TYPES)

export function isIngredient(value: unknown): value is IngredientName {
  return typeof value === 'string' && INGREDIENT_SET.has(value)
}

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && ORDER_STATUS_SET.has(value)
}

export function isOrderEventType(value: unknown): value is OrderEventType {
  return typeof value === 'string' && ORDER_EVENT_TYPE_SET.has(value)
}

export type Recipe = {
  id: string
  name: string
  items: Array<{ ingredient: IngredientName; quantity: number }>
}

export type Order = {
  id: string
  recipeId: string
  status: OrderStatus
  error?: string
  createdAt?: string
}
