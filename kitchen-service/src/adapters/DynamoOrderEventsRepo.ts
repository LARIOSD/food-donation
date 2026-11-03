import { injectable } from 'tsyringe'
import { PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import { isOrderEventType } from '../domain/types.js'
import type { OrderEvent, OrderEventsRepo } from '../ports/OrdersRepo.js'
import { CONFIG } from '../config.js'
import { assertPersistable } from './assertPersistable.js'
import { createOrdersDocument, isConditionalCheckFailed, type OrdersDocument } from './dynamoDocument.js'
import { readEventData } from './dynamoOrderReaders.js'
import {
  EVENT_SK_PREFIX,
  ORDER_EVENT_ITEM_TYPE,
  deterministicEventSk,
  orderKey,
} from './orderKeys.js'
import { orderEventItemSchema } from './schemas/order-items.schema.js'

const TABLE = CONFIG.dynamo.ordersTable

@injectable()
export class DynamoOrderEventsRepo implements OrderEventsRepo {
  private readonly doc: OrdersDocument

  constructor(doc?: OrdersDocument) {
    this.doc = doc ?? createOrdersDocument()
  }

  async append(event: OrderEvent): Promise<boolean> {
    const item = {
      PK: orderKey(event.orderId),
      SK: deterministicEventSk(event),
      type: ORDER_EVENT_ITEM_TYPE,
      orderId: event.orderId,
      at: event.at,
      eventType: event.type,
      data: event.data ?? null,
    }
    assertPersistable(orderEventItemSchema, item, ORDER_EVENT_ITEM_TYPE)
    try {
      await this.doc.send(new PutCommand({
        TableName: TABLE,
        Item: item,
        ConditionExpression: 'attribute_not_exists(PK) AND attribute_not_exists(SK)',
      }))
      return true
    } catch (error: unknown) {
      if (isConditionalCheckFailed(error)) return false
      throw error
    }
  }

  async getByOrderId(orderId: string): Promise<OrderEvent[]> {
    const res = await this.doc.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: 'PK = :pk AND begins_with(SK, :p)',
      ExpressionAttributeValues: { ':pk': orderKey(orderId), ':p': EVENT_SK_PREFIX },
    }))
    return (res.Items ?? []).flatMap((item) => {
      if (typeof item.at !== 'string' || !isOrderEventType(item.eventType)) return []
      return [{
        orderId,
        at: item.at,
        type: item.eventType,
        data: readEventData(item.data),
      }]
    })
  }
}
