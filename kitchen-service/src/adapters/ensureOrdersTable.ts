import { CreateTableCommand, DescribeTableCommand, DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { CONFIG } from '../config.js'
import { ConfigError } from '../errors.js'
import { ORDERS_TYPE_CREATED_AT_INDEX } from './orderKeys.js'

export async function ensureOrdersTable(): Promise<void> {
  const tableName = CONFIG.dynamo.ordersTable
  if (!tableName) throw new ConfigError('KITCHEN_ORDERS_TABLE no configurada', { name: 'KITCHEN_ORDERS_TABLE' })
  const client = new DynamoDBClient({
    region: CONFIG.dynamo.region,
    endpoint: CONFIG.dynamo.endpoint,
    maxAttempts: CONFIG.dynamo.maxAttempts,
    retryMode: 'standard',
  })
  for (let attempt = 0; attempt < CONFIG.dynamo.tableReadyAttempts; attempt += 1) {
    try {
      const described = await client.send(new DescribeTableCommand({ TableName: tableName }))
      if (described.Table?.TableStatus === 'ACTIVE') return
    } catch (error: unknown) {
      if (!isNamed(error, 'ResourceNotFoundException')) {
        await sleep(CONFIG.dynamo.tableReadyDelayMs)
        continue
      }
      try {
        await client.send(new CreateTableCommand({
          TableName: tableName,
          AttributeDefinitions: [
            { AttributeName: 'PK', AttributeType: 'S' },
            { AttributeName: 'SK', AttributeType: 'S' },
            { AttributeName: 'type', AttributeType: 'S' },
            { AttributeName: 'createdAt', AttributeType: 'S' },
          ],
          KeySchema: [
            { AttributeName: 'PK', KeyType: 'HASH' },
            { AttributeName: 'SK', KeyType: 'RANGE' },
          ],
          GlobalSecondaryIndexes: [
            {
              IndexName: ORDERS_TYPE_CREATED_AT_INDEX,
              KeySchema: [
                { AttributeName: 'type', KeyType: 'HASH' },
                { AttributeName: 'createdAt', KeyType: 'RANGE' },
              ],
              Projection: { ProjectionType: 'ALL' },
            },
          ],
          BillingMode: 'PAY_PER_REQUEST',
        }))
      } catch (createError: unknown) {
        if (!isNamed(createError, 'ResourceInUseException')) {
          await sleep(CONFIG.dynamo.tableReadyDelayMs)
          continue
        }
      }
    }
    await sleep(CONFIG.dynamo.tableReadyDelayMs)
  }
  throw new ConfigError(`DynamoDB no dejó activa la tabla ${tableName}`, { table: tableName })
}

function isNamed(error: unknown, name: string): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === name
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
