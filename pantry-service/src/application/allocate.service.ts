import type { AllocateResult, IngredientName, Inventory, PlateItem, PurchaseRecord } from '../domain/types.js';
import type { MarketPort } from '../ports/MarketPort.js';
import type { InventoryPort } from '../ports/InventoryPort.js';
import type { PantryEventPort } from '../ports/PantryEventPort.js';
import {
  CLAIM_TTL_SECONDS,
  CLAIM_WAIT_ATTEMPTS,
  CLAIM_WAIT_MS,
  DECREMENT_BACKOFF_BASE_MS,
  DECREMENT_BACKOFF_MAX_MS,
} from '../domain/allocationTiming.js';
import { CONFIG } from '../config.js';
import { IntegrationError, logError } from '../errors.js';
import { sleep } from '../sleep.js';

export async function allocatePlate(
  input: { orderId: string; items: PlateItem[] },
  inventory: InventoryPort,
  market: MarketPort,
  events?: PantryEventPort,
): Promise<AllocateResult> {
  const items = mergeItems(input.items);
  const existing = await inventory.findAllocation(input.orderId);
  if (existing) return existing;

  const claim = await inventory.tryClaim(input.orderId, CLAIM_TTL_SECONDS);
  if (claim === 'busy') {
    return waitForAllocation(input.orderId, inventory);
  }

  try {
    const purchases: PurchaseRecord[] = [];

    for (let attempt = 0; attempt < CONFIG.maxPurchaseAttempts; attempt += 1) {
      const stock = await inventory.getAll();
      const missing: IngredientName[] = [];

      for (const item of items) {
        let have = stock[item.ingredient] ?? 0;
        while (have < item.quantity) {
          const fresh = await inventory.getAll();
          have = fresh[item.ingredient] ?? 0;
          if (have >= item.quantity) break;
          const sold = await market.buy(item.ingredient);
          if (!Number.isInteger(sold) || sold <= 0) {
            missing.push(item.ingredient);
            break;
          }
          const record = await inventory.addPurchase({
            ingredient: item.ingredient,
            quantityRequested: item.quantity - have,
            quantityBought: sold,
          });
          purchases.push(record);
          have += sold;
        }
        if (missing.length > 0) break;
      }

      if (missing.length > 0) {
        return { ok: false, missing };
      }

      const result = await inventory.decrementPlate(input.orderId, items, purchases);
      if (result === 'decremented') {
        return publishAllocated(input.orderId, items, purchases, inventory, events);
      }
      if (result === 'already-allocated') {
        return readStoredAllocation(input.orderId, inventory);
      }
      if (result === 'conflict') {
        await sleep(Math.min(DECREMENT_BACKOFF_MAX_MS, DECREMENT_BACKOFF_BASE_MS * (2 ** attempt)));
        continue;
      }
      await sleep(Math.min(DECREMENT_BACKOFF_MAX_MS, DECREMENT_BACKOFF_BASE_MS * (2 ** attempt)));
    }

    const stock = await inventory.getAll();
    const missing = items
      .filter((item) => (stock[item.ingredient] ?? 0) < item.quantity)
      .map((item) => item.ingredient);
    if (missing.length > 0) {
      return { ok: false, missing };
    }

    const result = await inventory.decrementPlate(input.orderId, items, purchases);
    if (result === 'decremented') {
      return publishAllocated(input.orderId, items, purchases, inventory, events);
    }
    if (result === 'already-allocated') {
      return readStoredAllocation(input.orderId, inventory);
    }

    throw new IntegrationError('No se pudo descontar el plato tras varios intentos', {
      orderId: input.orderId,
    });
  } finally {
    await inventory.releaseClaim(input.orderId);
  }
}

async function waitForAllocation(orderId: string, inventory: InventoryPort): Promise<AllocateResult> {
  for (let attempt = 0; attempt < CLAIM_WAIT_ATTEMPTS; attempt += 1) {
    const stored = await inventory.findAllocation(orderId);
    if (stored) return stored;
    await sleep(CLAIM_WAIT_MS);
  }
  const late = await inventory.findAllocation(orderId);
  if (late) return late;
  throw new IntegrationError('Asignación en curso no terminó a tiempo', { orderId });
}

async function readStoredAllocation(orderId: string, inventory: InventoryPort): Promise<AllocateResult> {
  const stored = await inventory.findAllocation(orderId);
  if (stored) return stored;
  throw new IntegrationError('Asignación marcada sin fila persistida', { orderId });
}

async function publishAllocated(
  orderId: string,
  items: PlateItem[],
  purchases: PurchaseRecord[],
  inventory: InventoryPort,
  events?: PantryEventPort,
): Promise<AllocateResult> {
  const result: AllocateResult = { ok: true, allocated: items, purchases };
  if (!events) return result;
  try {
    const stock = await inventory.getAll();
    const at = new Date().toISOString();
    await events.publish({
      detailType: 'inventory.changed',
      detail: {
        id: `inventory#${orderId}`,
        orderId,
        at,
        inventory: stockRecord(stock),
      },
    });
    for (const purchase of purchases) {
      await events.publish({
        detailType: 'purchase.recorded',
        detail: {
          id: `purchase#${orderId}#${purchase.ingredient}#${purchase.at}#${purchase.suffix}`,
          orderId,
          ingredient: purchase.ingredient,
          quantity: purchase.quantity,
          quantityBought: purchase.quantityBought,
          at: purchase.at,
        },
      });
    }
  } catch (error: unknown) {
    logError(error, { orderId, publish: 'allocated' });
  }
  return result;
}

function stockRecord(stock: Inventory): Record<string, number> {
  const record: Record<string, number> = {};
  for (const [ingredient, quantity] of Object.entries(stock)) record[ingredient] = quantity;
  return record;
}

function mergeItems(items: PlateItem[]): PlateItem[] {
  const totals = new Map<IngredientName, number>();
  for (const item of items) {
    totals.set(item.ingredient, (totals.get(item.ingredient) ?? 0) + item.quantity);
  }
  return Array.from(totals, ([ingredient, quantity]) => ({ ingredient, quantity }));
}
