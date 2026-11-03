import { describe, expect, it } from 'vitest';
import { PutCommand } from '@aws-sdk/lib-dynamodb';
import { seedMissingStock } from '../../src/adapters/ensurePantry.js';

describe('seedMissingStock', () => {
  it('no pisa un ítem que ya existe', async () => {
    const stored = new Map<string, number>();
    const doc = {
      async send(command: PutCommand): Promise<void> {
        const item = command.input.Item;
        const key = typeof item?.PK === 'string' ? item.PK : '';
        const quantity = typeof item?.quantity === 'number' ? item.quantity : 0;
        if (stored.has(key)) {
          const error = new Error('exists');
          error.name = 'ConditionalCheckFailedException';
          throw error;
        }
        stored.set(key, quantity);
      },
    };

    await seedMissingStock(doc, 'pantry', 5);
    await seedMissingStock(doc, 'pantry', 99);

    expect(stored.size).toBeGreaterThan(0);
    for (const quantity of stored.values()) expect(quantity).toBe(5);
  });
});
