import { describe, expect, it } from 'vitest';
import { allocationItemSchema, inventorySeedItemSchema, purchaseItemSchema } from '../../../src/adapters/schemas/inventory-items.schema.js';

const now = '2026-01-01T00:00:00.000Z';

describe('inventory item schemas', () => {
  it('acepta compra, asignación y semilla', () => {
    expect(purchaseItemSchema.validate({
      PK: 'ING#tomato',
      SK: `PURCHASE#${now}#abc`,
      type: 'Purchase',
      ingredient: 'tomato',
      quantityRequested: 2,
      quantityBought: 1,
      at: now,
    }, { abortEarly: false }).error).toBeUndefined();
    expect(allocationItemSchema.validate({
      PK: 'ORDER#ord_1',
      SK: 'ALLOCATION',
      type: 'Allocation',
      orderId: 'ord_1',
      items: [{ ingredient: 'tomato', quantity: 1 }],
      purchases: [],
      at: now,
    }, { abortEarly: false }).error).toBeUndefined();
    expect(inventorySeedItemSchema.validate({
      PK: 'ING#tomato',
      SK: 'STOCK',
      type: 'Inventory',
      ingredient: 'tomato',
      quantity: 5,
      updatedAt: now,
      version: 1,
    }, { abortEarly: false }).error).toBeUndefined();
  });

  it('rechaza un ingrediente desconocido y una cantidad que no es entera', () => {
    expect(purchaseItemSchema.validate({
      PK: 'ING#bread',
      SK: `PURCHASE#${now}#abc`,
      type: 'Purchase',
      ingredient: 'bread',
      quantityRequested: 1,
      quantityBought: 1,
      at: now,
    }).error).toBeDefined();
    expect(allocationItemSchema.validate({
      PK: 'ORDER#ord_1',
      SK: 'ALLOCATION',
      type: 'Allocation',
      orderId: 'ord_1',
      items: [{ ingredient: 'tomato', quantity: 1.5 }],
      purchases: [],
      at: now,
    }).error).toBeDefined();
  });
});
