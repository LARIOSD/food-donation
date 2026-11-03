import { describe, expect, it } from 'vitest';
import { allocateSchema } from '../../../../src/presentation/api/schemas/allocate.schema.js';

describe('allocateSchema', () => {
  it('acepta un plato con ingredientes de la lista', () => {
    const { error, value } = allocateSchema.validate(
      { orderId: 'ord-1', items: [{ ingredient: 'tomato', quantity: 2 }] },
      { abortEarly: false },
    );
    expect(error).toBeUndefined();
    expect(value.orderId).toBe('ord-1');
  });

  it('rechaza ingrediente desconocido, cantidad no entera y orden vacía', () => {
    const { error } = allocateSchema.validate(
      { orderId: '', items: [{ ingredient: 'bread', quantity: 1.5 }] },
      { abortEarly: false },
    );
    expect(error).toBeDefined();
  });
});
