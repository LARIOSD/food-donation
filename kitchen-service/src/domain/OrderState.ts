import type { Order } from './types.js'
import { ORDER_STATUS } from './types.js'
import { invalidTransition, PREPARATION_FAILURE, unknownStatus } from './messages.js'
import { DomainError } from '../errors.js'

export interface OrderState {
  readonly status: Order['status']
  startPreparing(order: Order): Order
  markDelivered(order: Order): Order
  markFailed(order: Order, error?: string): Order
}

class QueuedState implements OrderState {
  readonly status = ORDER_STATUS.queued
  startPreparing(order: Order): Order {
    return { ...order, status: ORDER_STATUS.preparing, error: undefined }
  }
  markDelivered(_order: Order): Order {
    throw new DomainError(invalidTransition(ORDER_STATUS.queued, ORDER_STATUS.delivered), {
      from: ORDER_STATUS.queued,
      to: ORDER_STATUS.delivered,
    })
  }
  markFailed(order: Order, error?: string): Order {
    return { ...order, status: ORDER_STATUS.failed, error: error ?? PREPARATION_FAILURE }
  }
}

class PreparingState implements OrderState {
  readonly status = ORDER_STATUS.preparing
  startPreparing(_order: Order): Order {
    throw new DomainError(invalidTransition(ORDER_STATUS.preparing, ORDER_STATUS.preparing), {
      from: ORDER_STATUS.preparing,
      to: ORDER_STATUS.preparing,
    })
  }
  markDelivered(order: Order): Order {
    return { ...order, status: ORDER_STATUS.delivered, error: undefined }
  }
  markFailed(order: Order, error?: string): Order {
    return { ...order, status: ORDER_STATUS.failed, error: error ?? PREPARATION_FAILURE }
  }
}

class DeliveredState implements OrderState {
  readonly status = ORDER_STATUS.delivered
  startPreparing(_order: Order): Order {
    throw new DomainError(invalidTransition(ORDER_STATUS.delivered, ORDER_STATUS.preparing), {
      from: ORDER_STATUS.delivered,
      to: ORDER_STATUS.preparing,
    })
  }
  markDelivered(_order: Order): Order {
    throw new DomainError(invalidTransition(ORDER_STATUS.delivered, ORDER_STATUS.delivered), {
      from: ORDER_STATUS.delivered,
      to: ORDER_STATUS.delivered,
    })
  }
  markFailed(_order: Order): Order {
    throw new DomainError(invalidTransition(ORDER_STATUS.delivered, ORDER_STATUS.failed), {
      from: ORDER_STATUS.delivered,
      to: ORDER_STATUS.failed,
    })
  }
}

class FailedState implements OrderState {
  readonly status = ORDER_STATUS.failed
  startPreparing(_order: Order): Order {
    throw new DomainError(invalidTransition(ORDER_STATUS.failed, ORDER_STATUS.preparing), {
      from: ORDER_STATUS.failed,
      to: ORDER_STATUS.preparing,
    })
  }
  markDelivered(_order: Order): Order {
    throw new DomainError(invalidTransition(ORDER_STATUS.failed, ORDER_STATUS.delivered), {
      from: ORDER_STATUS.failed,
      to: ORDER_STATUS.delivered,
    })
  }
  markFailed(_order: Order): Order {
    throw new DomainError(invalidTransition(ORDER_STATUS.failed, ORDER_STATUS.failed), {
      from: ORDER_STATUS.failed,
      to: ORDER_STATUS.failed,
    })
  }
}

export function createStateFor(order: Order): OrderState {
  switch (order.status) {
    case ORDER_STATUS.queued:
      return new QueuedState()
    case ORDER_STATUS.preparing:
      return new PreparingState()
    case ORDER_STATUS.delivered:
      return new DeliveredState()
    case ORDER_STATUS.failed:
      return new FailedState()
    default: {
      const unexpected: never = order.status
      throw new DomainError(unknownStatus(unexpected))
    }
  }
}
