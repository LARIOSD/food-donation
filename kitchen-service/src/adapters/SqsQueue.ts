import { injectable } from 'tsyringe'
import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs'
import { CONFIG } from '../config.js'
import { ORDERS_QUEUE_ENV, ORDERS_QUEUE_MISSING } from '../domain/messages.js'
import { ConfigError } from '../errors.js'
import type { QueuePort } from '../ports/QueuePort.js'

const ORDERS_QUEUE_URL = CONFIG.sqs.ordersQueueUrl
const SQS_REGION = CONFIG.sqs.region

type ParsedQueueMessage =
  | { kind: 'prepare'; orderId: string }
  | { kind: 'discard'; reason: string }

@injectable()
export class SqsQueue implements QueuePort {
  private readonly sqs = new SQSClient({
    region: SQS_REGION,
    maxAttempts: CONFIG.sqs.maxAttempts,
    retryMode: 'standard',
    ...(CONFIG.sqs.endpoint ? { endpoint: CONFIG.sqs.endpoint } : {}),
  })

  async enqueuePrepare(orderId: string): Promise<void> {
    if (!ORDERS_QUEUE_URL) throw new ConfigError(ORDERS_QUEUE_MISSING, { name: ORDERS_QUEUE_ENV })
    await this.sqs.send(new SendMessageCommand({
      QueueUrl: ORDERS_QUEUE_URL,
      MessageGroupId: orderId,
      MessageDeduplicationId: orderId,
      MessageBody: JSON.stringify({ orderId }),
    }))
  }
}

export function parseQueueMessage(body: string | undefined): ParsedQueueMessage {
  let payload: unknown
  try {
    payload = JSON.parse(body || '{}') as unknown
  } catch {
    return { kind: 'discard', reason: 'Mensaje SQS con JSON inválido' }
  }
  const orderId = readOrderId(payload)
  if (!orderId) return { kind: 'discard', reason: 'Mensaje SQS sin orderId' }
  return { kind: 'prepare', orderId }
}

function readOrderId(payload: unknown): string | undefined {
  if (typeof payload !== 'object' || payload === null || !('orderId' in payload)) return undefined
  return typeof payload.orderId === 'string' && payload.orderId.length > 0 ? payload.orderId : undefined
}
