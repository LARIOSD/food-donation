import type { AnalyticsOrder } from '../domain/analytics.js'
import { isIngredient, isOrderStatus, type Order } from '../domain/types.js'
import type { OrderEventData } from '../ports/OrdersRepo.js'

export function readOrder(item: Record<string, unknown> | undefined): Order | undefined {
  if (!item) return undefined
  if (typeof item.orderId !== 'string' || item.orderId.length === 0) return undefined
  if (typeof item.recipeId !== 'string' || item.recipeId.length === 0) return undefined
  if (!isOrderStatus(item.status)) return undefined
  const error = typeof item.error === 'string' ? item.error : undefined
  const createdAt = typeof item.createdAt === 'string' ? item.createdAt : undefined
  return { id: item.orderId, recipeId: item.recipeId, status: item.status, error, createdAt }
}

export function readAnalyticsOrder(item: Record<string, unknown> | undefined): AnalyticsOrder | undefined {
  if (!item) return undefined
  if (typeof item.orderId !== 'string' || item.orderId.length === 0) return undefined
  if (typeof item.recipeId !== 'string' || item.recipeId.length === 0) return undefined
  if (!isOrderStatus(item.status)) return undefined
  if (typeof item.createdAt !== 'string') return undefined
  const error = typeof item.error === 'string' ? item.error : undefined
  const updatedAt = typeof item.updatedAt === 'string' ? item.updatedAt : undefined
  return {
    id: item.orderId,
    recipeId: item.recipeId,
    status: item.status,
    error,
    createdAt: item.createdAt,
    updatedAt,
  }
}

export function readEventData(value: unknown): OrderEventData | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const data: OrderEventData = {}
  if ('error' in value && typeof value.error === 'string') data.error = value.error
  if ('reason' in value && typeof value.reason === 'string') data.reason = value.reason
  if ('ingredient' in value && isIngredient(value.ingredient)) data.ingredient = value.ingredient
  if ('quantityBought' in value && typeof value.quantityBought === 'number') data.quantityBought = value.quantityBought
  if ('items' in value && Array.isArray(value.items)) {
    const items = value.items.flatMap((entry: unknown) => {
      if (typeof entry !== 'object' || entry === null || !('ingredient' in entry) || !('quantity' in entry)) return []
      if (!isIngredient(entry.ingredient) || typeof entry.quantity !== 'number') return []
      return [{ ingredient: entry.ingredient, quantity: entry.quantity }]
    })
    if (items.length > 0) data.items = items
  }
  return data
}

export function readOrderIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0)
}
