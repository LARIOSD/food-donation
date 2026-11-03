import {
  CreateTableCommand,
  DescribeTableCommand,
  UpdateTableCommand,
  type DynamoDBClient,
} from '@aws-sdk/client-dynamodb';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { CONFIG } from '../config.js';
import { VALID_INGREDIENTS } from '../domain/types.js';
import { ConfigError } from '../errors.js';
import { sleep } from '../sleep.js';
import { assertPersistable } from './assertPersistable.js';
import { createDocumentClient, createDynamoClient } from './dynamoClient.js';
import { INVENTORY_ITEM_TYPE, PURCHASES_BY_AT_INDEX, STOCK_SK, ingredientKey } from './inventoryKeys.js';
import { inventorySeedItemSchema } from './schemas/inventory-items.schema.js';

const PURCHASES_INDEX_ATTRIBUTES = [
  { AttributeName: 'type', AttributeType: 'S' as const },
  { AttributeName: 'at', AttributeType: 'S' as const },
];

const PURCHASES_INDEX = {
  IndexName: PURCHASES_BY_AT_INDEX,
  KeySchema: [
    { AttributeName: 'type', KeyType: 'HASH' as const },
    { AttributeName: 'at', KeyType: 'RANGE' as const },
  ],
  Projection: { ProjectionType: 'ALL' as const },
};

type SeedDocument = {
  send(command: PutCommand): Promise<unknown>;
};

export async function ensurePantrySeed(): Promise<void> {
  const client = createDynamoClient();
  await ensureTable(client, CONFIG.dynamoTable);
  await seedMissingStock(createDocumentClient(client), CONFIG.dynamoTable, CONFIG.initialStock);
}

export async function seedMissingStock(doc: SeedDocument, tableName: string, quantity: number): Promise<void> {
  const now = new Date().toISOString();
  for (const ingredient of VALID_INGREDIENTS) {
    const item = {
      PK: ingredientKey(ingredient),
      SK: STOCK_SK,
      type: INVENTORY_ITEM_TYPE,
      ingredient,
      quantity,
      updatedAt: now,
      version: 1,
    };
    assertPersistable(inventorySeedItemSchema, item, INVENTORY_ITEM_TYPE);
    try {
      await doc.send(new PutCommand({
        TableName: tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(PK)',
      }));
    } catch (error: unknown) {
      if (!isNamed(error, 'ConditionalCheckFailedException')) throw error;
    }
  }
}

async function ensureTable(client: DynamoDBClient, tableName: string): Promise<void> {
  for (let attempt = 0; attempt < CONFIG.tableReadyAttempts; attempt += 1) {
    try {
      const described = await client.send(new DescribeTableCommand({ TableName: tableName }));
      if (described.Table?.TableStatus !== 'ACTIVE') {
        await sleep(CONFIG.tableReadyDelayMs);
        continue;
      }
      if (hasPurchasesIndex(described.Table.GlobalSecondaryIndexes)) {
        const indexStatus = described.Table.GlobalSecondaryIndexes
          ?.find((index) => index.IndexName === PURCHASES_BY_AT_INDEX)
          ?.IndexStatus;
        if (indexStatus === 'ACTIVE' || indexStatus === undefined) return;
        await sleep(CONFIG.tableReadyDelayMs);
        continue;
      }
      await client.send(new UpdateTableCommand({
        TableName: tableName,
        AttributeDefinitions: PURCHASES_INDEX_ATTRIBUTES,
        GlobalSecondaryIndexUpdates: [{ Create: PURCHASES_INDEX }],
      }));
      await sleep(CONFIG.tableReadyDelayMs);
      continue;
    } catch (error: unknown) {
      if (!isNamed(error, 'ResourceNotFoundException')) {
        if (isNamed(error, 'ResourceInUseException') || isNamed(error, 'ValidationException')) {
          await sleep(CONFIG.tableReadyDelayMs);
          continue;
        }
        await sleep(CONFIG.tableReadyDelayMs);
        continue;
      }
      try {
        await client.send(new CreateTableCommand({
          TableName: tableName,
          AttributeDefinitions: [
            { AttributeName: 'PK', AttributeType: 'S' },
            { AttributeName: 'SK', AttributeType: 'S' },
            ...PURCHASES_INDEX_ATTRIBUTES,
          ],
          KeySchema: [
            { AttributeName: 'PK', KeyType: 'HASH' },
            { AttributeName: 'SK', KeyType: 'RANGE' },
          ],
          GlobalSecondaryIndexes: [PURCHASES_INDEX],
          BillingMode: 'PAY_PER_REQUEST',
        }));
      } catch (createError: unknown) {
        if (!isNamed(createError, 'ResourceInUseException')) {
          await sleep(CONFIG.tableReadyDelayMs);
          continue;
        }
      }
    }
    await sleep(CONFIG.tableReadyDelayMs);
  }
  throw new ConfigError(`DynamoDB no dejó activa la tabla ${tableName}`, { table: tableName });
}

function hasPurchasesIndex(
  indexes: { IndexName?: string }[] | undefined,
): boolean {
  return indexes?.some((index) => index.IndexName === PURCHASES_BY_AT_INDEX) ?? false;
}

function isNamed(error: unknown, name: string): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === name;
}
