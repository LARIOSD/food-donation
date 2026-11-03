import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import { CONFIG } from '../config.js'

export type OrdersDocument = Pick<DynamoDBDocumentClient, 'send'>

export function createOrdersDocument(): OrdersDocument {
  const client = new DynamoDBClient({
    region: CONFIG.dynamo.region,
    endpoint: CONFIG.dynamo.endpoint,
    maxAttempts: CONFIG.dynamo.maxAttempts,
    retryMode: 'standard',
  })
  return DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } })
}

export function isConditionalCheckFailed(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'ConditionalCheckFailedException'
}
