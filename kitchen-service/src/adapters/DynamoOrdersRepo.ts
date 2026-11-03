import { injectable } from 'tsyringe'
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import { IDEMPOTENCY_COUNT_MISMATCH } from '../domain/messages.js'
import type { AnalyticsOrder } from '../domain/analytics.js'
import type { Order } from '../domain/types.js'
import { ConflictError } from '../errors.js'
import type { IdempotencyRecord, OrderListWindow, OrderWindow, OrdersRepo } from '../ports/OrdersRepo.js'
import { CONFIG } from '../config.js'
import { assertPersistable } from './assertPersistable.js'
import { createOrdersDocument, isConditionalCheckFailed, type OrdersDocument } from './dynamoDocument.js'
import { readAnalyticsOrder, readOrder, readOrderIds } from './dynamoOrderReaders.js'
import {
  IDEMPOTENCY_ITEM_TYPE,
  IDEMPOTENCY_SK,
  ORDER_ITEM_TYPE,
  ORDER_STATE_SK,
  ORDERS_TYPE_CREATED_AT_INDEX,
  idempotencyKey,
  orderKey,
} from './orderKeys.js'
import { idempotencyItemSchema, orderItemSchema, orderUpdateSchema } from './schemas/order-items.schema.js'

const TABLE = CONFIG.dynamo.ordersTable

@injectable()
export class DynamoOrdersRepo implements OrdersRepo {
  private readonly doc: OrdersDocument

  constructor(doc?: OrdersDocument) {
    this.doc = doc ?? createOrdersDocument()
  }

  async save(order: Order): Promise<void> {
    const now = new Date().toISOString()
    const item = {
      PK: orderKey(order.id),
      SK: ORDER_STATE_SK,
      type: ORDER_ITEM_TYPE,
      orderId: order.id,
      recipeId: order.recipeId,
      status: order.status,
      error: order.error ?? null,
      createdAt: order.createdAt ?? now,
      updatedAt: now,
    }
    assertPersistable(orderItemSchema, item, ORDER_ITEM_TYPE)
    await this.doc.send(new PutCommand({
      TableName: TABLE,
      Item: item,
      ConditionExpression: 'attribute_not_exists(PK)',
    }))
  }

  async getAll(): Promise<Order[]> {
    const window = await this.listOrders(Number.MAX_SAFE_INTEGER)
    return window.orders
  }

  async listOrders(limit: number): Promise<OrderListWindow> {
    const orders: Order[] = []
    let exclusiveStartKey: Record<string, unknown> | undefined
    const fetchLimit = limit === Number.MAX_SAFE_INTEGER ? undefined : limit + 1
    do {
      const res = await this.doc.send(new QueryCommand({
        TableName: TABLE,
        IndexName: ORDERS_TYPE_CREATED_AT_INDEX,
        KeyConditionExpression: '#t = :order',
        ExpressionAttributeNames: { '#t': 'type' },
        ExpressionAttributeValues: { ':order': ORDER_ITEM_TYPE },
        ExclusiveStartKey: exclusiveStartKey,
        ...(fetchLimit !== undefined ? { Limit: Math.min(fetchLimit - orders.length, 100) } : {}),
      }))
      for (const item of res.Items ?? []) {
        const order = readOrder(item)
        if (order) orders.push(order)
        if (fetchLimit !== undefined && orders.length >= fetchLimit) break
      }
      exclusiveStartKey = res.LastEvaluatedKey as Record<string, unknown> | undefined
    } while (exclusiveStartKey && (fetchLimit === undefined || orders.length < fetchLimit))
    if (fetchLimit === undefined) return { orders, complete: true }
    const complete = orders.length <= limit
    return { orders: orders.slice(0, limit), complete }
  }

  async queryCreatedBetween(from: string, to: string, limit: number): Promise<OrderWindow> {
    const orders: AnalyticsOrder[] = []
    let exclusiveStartKey: Record<string, unknown> | undefined
    const fetchLimit = limit + 1
    do {
      const res = await this.doc.send(new QueryCommand({
        TableName: TABLE,
        IndexName: ORDERS_TYPE_CREATED_AT_INDEX,
        KeyConditionExpression: '#t = :order AND #c BETWEEN :from AND :to',
        ExpressionAttributeNames: { '#t': 'type', '#c': 'createdAt' },
        ExpressionAttributeValues: {
          ':order': ORDER_ITEM_TYPE,
          ':from': from,
          ':to': to,
        },
        ExclusiveStartKey: exclusiveStartKey,
      }))
      for (const item of res.Items ?? []) {
        const order = readAnalyticsOrder(item)
        if (order) orders.push(order)
        if (orders.length >= fetchLimit) break
      }
      exclusiveStartKey = orders.length >= fetchLimit
        ? undefined
        : res.LastEvaluatedKey as Record<string, unknown> | undefined
    } while (exclusiveStartKey)
    const complete = orders.length <= limit
    return { complete, orders: orders.slice(0, limit) }
  }

  async getById(id: string): Promise<Order | undefined> {
    const res = await this.doc.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: orderKey(id), SK: ORDER_STATE_SK },
      ConsistentRead: true,
    }))
    return readOrder(res.Item)
  }

  async update(order: Order, expectedStatus: Order['status']): Promise<boolean> {
    const now = new Date().toISOString()
    const values = {
      status: order.status,
      error: order.error ?? null,
      updatedAt: now,
    }
    assertPersistable(orderUpdateSchema, values, ORDER_ITEM_TYPE)
    try {
      await this.doc.send(new UpdateCommand({
        TableName: TABLE,
        Key: { PK: orderKey(order.id), SK: ORDER_STATE_SK },
        UpdateExpression: 'SET #s = :s, #err = :e, updatedAt = :u',
        ConditionExpression: '#s = :expected',
        ExpressionAttributeNames: { '#s': 'status', '#err': 'error' },
        ExpressionAttributeValues: {
          ':s': values.status,
          ':e': values.error,
          ':u': values.updatedAt,
          ':expected': expectedStatus,
        },
      }))
      return true
    } catch (error: unknown) {
      if (isConditionalCheckFailed(error)) return false
      throw error
    }
  }

  async getIdempotency(key: string): Promise<IdempotencyRecord | undefined> {
    const res = await this.doc.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: idempotencyKey(key), SK: IDEMPOTENCY_SK },
      ConsistentRead: true,
    }))
    if (!res.Item) return undefined
    const count = typeof res.Item.count === 'number' ? res.Item.count : 0
    return {
      count,
      orderIds: readOrderIds(res.Item.orderIds),
      enqueuedOrderIds: readOrderIds(res.Item.enqueuedOrderIds),
    }
  }

  async claimIdempotency(key: string, count: number): Promise<IdempotencyRecord | null> {
    const now = new Date().toISOString()
    const item = {
      PK: idempotencyKey(key),
      SK: IDEMPOTENCY_SK,
      type: IDEMPOTENCY_ITEM_TYPE,
      idempotencyKey: key,
      count,
      orderIds: [] as string[],
      enqueuedOrderIds: [] as string[],
      createdAt: now,
      updatedAt: now,
    }
    assertPersistable(idempotencyItemSchema, item, IDEMPOTENCY_ITEM_TYPE)
    try {
      await this.doc.send(new PutCommand({
        TableName: TABLE,
        Item: item,
        ConditionExpression: 'attribute_not_exists(PK)',
      }))
      return null
    } catch (error: unknown) {
      if (!isConditionalCheckFailed(error)) throw error
      const existing = await this.getIdempotency(key)
      if (!existing) throw error
      if (existing.count !== count) {
        throw new ConflictError(IDEMPOTENCY_COUNT_MISMATCH, { key, count, existing: existing.count })
      }
      return existing
    }
  }

  async saveIdempotency(key: string, record: IdempotencyRecord): Promise<void> {
    const now = new Date().toISOString()
    const item = {
      PK: idempotencyKey(key),
      SK: IDEMPOTENCY_SK,
      type: IDEMPOTENCY_ITEM_TYPE,
      idempotencyKey: key,
      count: record.count,
      orderIds: [...record.orderIds],
      enqueuedOrderIds: [...record.enqueuedOrderIds],
      createdAt: now,
      updatedAt: now,
    }
    assertPersistable(idempotencyItemSchema, item, IDEMPOTENCY_ITEM_TYPE)
    try {
      await this.doc.send(new UpdateCommand({
        TableName: TABLE,
        Key: { PK: item.PK, SK: item.SK },
        UpdateExpression: 'SET #t = :type, idempotencyKey = :key, #count = :count, orderIds = :ids, enqueuedOrderIds = :enqueued, createdAt = if_not_exists(createdAt, :now), updatedAt = :now',
        ConditionExpression: 'attribute_not_exists(PK) OR #count = :count',
        ExpressionAttributeNames: { '#t': 'type', '#count': 'count' },
        ExpressionAttributeValues: {
          ':type': item.type,
          ':key': item.idempotencyKey,
          ':count': item.count,
          ':ids': item.orderIds,
          ':enqueued': item.enqueuedOrderIds,
          ':now': now,
        },
      }))
    } catch (error: unknown) {
      if (!isConditionalCheckFailed(error)) throw error
      throw new ConflictError(IDEMPOTENCY_COUNT_MISMATCH, { key, count: record.count })
    }
  }
}
