import type { OrderStatus } from './types.js'

export const PREPARATION_FAILURE = 'Fallo en preparación'
export const NO_RECIPES = 'No hay recetas'
export const RECIPE_NOT_FOUND = 'Receta no encontrada'
export const PANTRY_UNAVAILABLE = 'Bodega no disponible'
export const ASSISTANT_UNAVAILABLE = 'El asistente no está disponible'
export const ASSISTANT_OUT_OF_SCOPE =
  'Solo puedo ayudarte con la jornada de donación: bodega, platos, recetas, compras y el lote.'
export const ORDERS_QUEUE_ENV = 'SQS_ORDERS_QUEUE_URL'

export function assistantOverLimit(maxOrderCount: number): string {
  return `El máximo por pedido es ${maxOrderCount} platos en un solo lote. No puedo partir el tope en varios lotes ni crear el pedido desde el chat.`
}
export const ORDERS_QUEUE_MISSING = `${ORDERS_QUEUE_ENV} no configurada`
export const IDEMPOTENCY_COUNT_MISMATCH = 'La Idempotency-Key ya se usó con otro count'

export function missingIngredients(names: readonly string[]): string {
  return `Falta: ${names.join(', ')}`
}

export function invalidTransition(from: OrderStatus, to: OrderStatus): string {
  return `Transición inválida: ${from} → ${to}`
}

export function unknownStatus(status: string): string {
  return `Estado desconocido: ${status}`
}
