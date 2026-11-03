import { createHash, randomBytes } from 'node:crypto';
import { injectable } from 'tsyringe';
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { AddPurchaseInput, DecrementResult, InventoryPort, PurchaseRange } from '../ports/InventoryPort.js';
import type {
  AllocateSuccess,
  Inventory,
  PlateItem,
  PurchaseRecord,
} from '../domain/types.js';
import { emptyInventory, VALID_INGREDIENTS, isIngredient } from '../domain/types.js';
import { CONFIG } from '../config.js';
import { IntegrationError } from '../errors.js';
import { assertPersistable } from './assertPersistable.js';
import { createDocumentClient } from './dynamoClient.js';
import {
  ALLOCATION_ITEM_TYPE,
  ALLOCATION_SK,
  CLAIM_ITEM_TYPE,
  CLAIM_SK,
  INVENTORY_ITEM_TYPE,
  PURCHASE_ITEM_TYPE,
  PURCHASES_BY_AT_INDEX,
  STOCK_SK,
  ingredientKey,
  orderKey,
  purchaseKey,
} from './inventoryKeys.js';
import type { ClaimResult } from '../ports/InventoryPort.js';
import { allocationItemSchema, purchaseItemSchema } from './schemas/inventory-items.schema.js';

const TABLE = CONFIG.dynamoTable;
const BATCH_GET_ATTEMPTS = 5;

type InventoryDocument = Pick<DynamoDBDocumentClient, 'send'>;
type StockKey = { PK: string; SK: string };

@injectable()
export class DynamoInventory implements InventoryPort {
  private readonly doc: InventoryDocument;

  constructor(doc?: InventoryDocument) {
    this.doc = doc ?? createDocumentClient();
  }

  async getAll(): Promise<Inventory> {
    let keys: StockKey[] = VALID_INGREDIENTS.map((ingredient) => ({
      PK: ingredientKey(ingredient),
      SK: STOCK_SK,
    }));
    const inventory = emptyInventory();

    for (let attempt = 0; attempt < BATCH_GET_ATTEMPTS && keys.length > 0; attempt += 1) {
      const response = await this.doc.send(new BatchGetCommand({
        RequestItems: {
          [TABLE]: { Keys: keys, ConsistentRead: true },
        },
      }));
      for (const item of response.Responses?.[TABLE] ?? []) {
        if (isIngredient(item.ingredient) && typeof item.quantity === 'number') {
          inventory[item.ingredient] = item.quantity;
        }
      }
      const unprocessed = response.UnprocessedKeys?.[TABLE]?.Keys;
      keys = Array.isArray(unprocessed)
        ? unprocessed.filter((key): key is StockKey => (
          typeof key === 'object'
          && key !== null
          && typeof key.PK === 'string'
          && typeof key.SK === 'string'
        ))
        : [];
    }

    if (keys.length > 0) {
      throw new IntegrationError('DynamoDB no devolvió todas las claves de inventario', {
        remaining: keys.length,
      });
    }
    return inventory;
  }

  async getPurchases(range?: PurchaseRange): Promise<PurchaseRecord[]> {
    const purchases: PurchaseRecord[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;
    const keyCondition = range
      ? '#t = :purchase AND #at BETWEEN :from AND :to'
      : '#t = :purchase';
    const names: Record<string, string> = range
      ? { '#t': 'type', '#at': 'at' }
      : { '#t': 'type' };
    const values: Record<string, string> = range
      ? { ':purchase': PURCHASE_ITEM_TYPE, ':from': range.from, ':to': range.to }
      : { ':purchase': PURCHASE_ITEM_TYPE };

    do {
      const response = await this.doc.send(new QueryCommand({
        TableName: TABLE,
        IndexName: PURCHASES_BY_AT_INDEX,
        KeyConditionExpression: keyCondition,
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {}),
      }));
      for (const item of response.Items ?? []) {
        if (!isIngredient(item.ingredient) || typeof item.quantityBought !== 'number' || typeof item.at !== 'string') {
          continue;
        }
        purchases.push({
          ingredient: item.ingredient,
          quantity: typeof item.quantityRequested === 'number' ? item.quantityRequested : item.quantityBought,
          quantityBought: item.quantityBought,
          at: item.at,
          suffix: readPurchaseSuffix(typeof item.SK === 'string' ? item.SK : undefined),
        });
      }
      exclusiveStartKey = response.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (exclusiveStartKey);

    return purchases;
  }

  async addPurchase(input: AddPurchaseInput): Promise<PurchaseRecord> {
    const at = new Date().toISOString();
    const suffix = randomBytes(3).toString('hex');
    const item = {
      PK: ingredientKey(input.ingredient),
      SK: purchaseKey(at, suffix),
      type: PURCHASE_ITEM_TYPE,
      ingredient: input.ingredient,
      quantityRequested: input.quantityRequested,
      quantityBought: input.quantityBought,
      at,
    };
    assertPersistable(purchaseItemSchema, item, PURCHASE_ITEM_TYPE);
    const record: PurchaseRecord = {
      ingredient: input.ingredient,
      quantity: input.quantityRequested,
      quantityBought: input.quantityBought,
      at,
      suffix,
    };
    try {
      await this.doc.send(new TransactWriteCommand({
        ClientRequestToken: purchaseClientToken(input.ingredient, at, suffix),
        TransactItems: [
          {
            Update: {
              TableName: TABLE,
              Key: { PK: ingredientKey(input.ingredient), SK: STOCK_SK },
              UpdateExpression: 'ADD quantity :bought SET ingredient = :ingredient, updatedAt = :now, #t = if_not_exists(#t, :type)',
              ExpressionAttributeNames: { '#t': 'type' },
              ExpressionAttributeValues: {
                ':bought': input.quantityBought,
                ':ingredient': input.ingredient,
                ':now': at,
                ':type': INVENTORY_ITEM_TYPE,
              },
            },
          },
          {
            Put: {
              TableName: TABLE,
              Item: item,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
        ],
      }));
      return record;
    } catch (error: unknown) {
      const reasons = cancellationCodes(error);
      if (!reasons.includes('ConditionalCheckFailed')) throw error;
      const stored = await this.readPurchaseItem(item.PK, item.SK);
      if (stored) return stored;
      throw error;
    }
  }

  private async readPurchaseItem(pk: string, sk: string): Promise<PurchaseRecord | undefined> {
    const response = await this.doc.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: pk, SK: sk },
      ConsistentRead: true,
    }));
    const item = response.Item;
    if (!item || !isIngredient(item.ingredient) || typeof item.quantityBought !== 'number' || typeof item.at !== 'string') {
      return undefined;
    }
    return {
      ingredient: item.ingredient,
      quantity: typeof item.quantityRequested === 'number' ? item.quantityRequested : item.quantityBought,
      quantityBought: item.quantityBought,
      at: item.at,
      suffix: readPurchaseSuffix(typeof item.SK === 'string' ? item.SK : sk),
    };
  }

  async tryClaim(orderId: string, ttlSeconds: number): Promise<ClaimResult> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();
    try {
      await this.doc.send(new PutCommand({
        TableName: TABLE,
        Item: {
          PK: orderKey(orderId),
          SK: CLAIM_SK,
          type: CLAIM_ITEM_TYPE,
          orderId,
          expiresAt,
          updatedAt: now.toISOString(),
        },
        ConditionExpression: 'attribute_not_exists(PK) OR expiresAt < :now',
        ExpressionAttributeValues: { ':now': now.toISOString() },
      }));
      return 'claimed';
    } catch (error: unknown) {
      if (isConditionalCheckFailed(error)) return 'busy';
      throw error;
    }
  }

  async releaseClaim(orderId: string): Promise<void> {
    await this.doc.send(new DeleteCommand({
      TableName: TABLE,
      Key: { PK: orderKey(orderId), SK: CLAIM_SK },
    }));
  }

  async findAllocation(orderId: string): Promise<AllocateSuccess | undefined> {
    const response = await this.doc.send(new GetCommand({
      TableName: TABLE,
      Key: { PK: orderKey(orderId), SK: ALLOCATION_SK },
      ConsistentRead: true,
    }));
    const item = response.Item;
    if (!item) return undefined;
    return {
      ok: true,
      allocated: readItems(item.items),
      purchases: readPurchases(item.purchases),
    };
  }

  async decrementPlate(orderId: string, items: PlateItem[], purchases: PurchaseRecord[]): Promise<DecrementResult> {
    const now = new Date().toISOString();
    const item = {
      PK: orderKey(orderId),
      SK: ALLOCATION_SK,
      type: ALLOCATION_ITEM_TYPE,
      orderId,
      items,
      purchases,
      at: now,
    };
    assertPersistable(allocationItemSchema, item, ALLOCATION_ITEM_TYPE);
    try {
      await this.doc.send(new TransactWriteCommand({
        TransactItems: [
          ...items.map((plateItem) => ({
            Update: {
              TableName: TABLE,
              Key: { PK: ingredientKey(plateItem.ingredient), SK: STOCK_SK },
              ConditionExpression: 'quantity >= :dec',
              UpdateExpression: 'SET quantity = quantity - :dec, updatedAt = :now',
              ExpressionAttributeValues: {
                ':dec': plateItem.quantity,
                ':now': now,
              },
            },
          })),
          {
            Put: {
              TableName: TABLE,
              Item: item,
              ConditionExpression: 'attribute_not_exists(PK)',
            },
          },
        ],
      }));
      return 'decremented';
    } catch (error: unknown) {
      const reasons = cancellationCodes(error);
      if (reasons.length === 0) throw error;
      if (reasons[reasons.length - 1] === 'ConditionalCheckFailed') return 'already-allocated';
      if (reasons.some((code) => code === 'ConditionalCheckFailed')) return 'insufficient';
      if (reasons.some((code) => CONTENTION_CODES.has(code))) return 'conflict';
      throw error;
    }
  }
}

function isConditionalCheckFailed(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'name' in error && error.name === 'ConditionalCheckFailedException';
}

function readPurchaseSuffix(sk: string | undefined): string {
  if (!sk) return '0';
  const parts = sk.split('#');
  return parts[parts.length - 1] ?? sk;
}

const CONTENTION_CODES = new Set([
  'TransactionConflict',
  'ThrottlingError',
  'ProvisionedThroughputExceeded',
]);

function cancellationCodes(error: unknown): string[] {
  if (!(error instanceof TransactionCanceledException)) return [];
  return (error.CancellationReasons ?? []).map((reason) => reason.Code ?? '');
}

function purchaseClientToken(ingredient: string, at: string, suffix: string): string {
  return createHash('sha256')
    .update(`${ingredient}|${at}|${suffix}`)
    .digest('hex')
    .slice(0, 36);
}

function readItems(value: unknown): PlateItem[] {
  if (!Array.isArray(value)) return [];
  const items: PlateItem[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    if (!('ingredient' in entry) || !('quantity' in entry)) continue;
    if (!isIngredient(entry.ingredient) || typeof entry.quantity !== 'number') continue;
    items.push({ ingredient: entry.ingredient, quantity: entry.quantity });
  }
  return items;
}

function readPurchases(value: unknown): PurchaseRecord[] {
  if (!Array.isArray(value)) return [];
  const purchases: PurchaseRecord[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    if (!('ingredient' in entry) || !('quantityBought' in entry) || !('at' in entry)) continue;
    if (!isIngredient(entry.ingredient) || typeof entry.quantityBought !== 'number' || typeof entry.at !== 'string') {
      continue;
    }
    const quantity = 'quantity' in entry && typeof entry.quantity === 'number' ? entry.quantity : entry.quantityBought;
    const suffix = 'suffix' in entry && typeof entry.suffix === 'string' ? entry.suffix : entry.at;
    purchases.push({
      ingredient: entry.ingredient,
      quantity,
      quantityBought: entry.quantityBought,
      at: entry.at,
      suffix,
    });
  }
  return purchases;
}
