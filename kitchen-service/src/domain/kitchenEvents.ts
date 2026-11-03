export const KITCHEN_EVENT_SOURCE = 'kitchen.orders'

export const ORDER_DETAIL_TYPE = {
  preparing: 'order.preparing',
  allocated: 'order.allocated',
  purchased: 'order.purchased',
  delivered: 'order.delivered',
  failed: 'order.failed',
} as const

export type OrderDetailType = (typeof ORDER_DETAIL_TYPE)[keyof typeof ORDER_DETAIL_TYPE]

export function orderEventId(orderId: string, type: string, ingredient?: string): string {
  if (type === 'purchased') return `${orderId}#purchased#${ingredient ?? 'unknown'}`
  return `${orderId}#${type}`
}
