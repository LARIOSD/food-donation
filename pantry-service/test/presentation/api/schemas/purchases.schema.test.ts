import { describe, expect, it } from 'vitest';
import { purchasesRequestSchema } from '../../../../src/presentation/api/schemas/purchases.schema.js';

describe('purchasesRequestSchema', () => {
  it('acepta query vacío', () => {
    const result = purchasesRequestSchema.query.validate({}, { abortEarly: false, stripUnknown: true });
    expect(result.error).toBeUndefined();
  });

  it('exige from y to juntos', () => {
    const result = purchasesRequestSchema.query.validate(
      { from: '2024-01-01T00:00:00.000Z' },
      { abortEarly: false, stripUnknown: true },
    );
    expect(result.error).toBeDefined();
  });

  it('rechaza to menor que from', () => {
    const result = purchasesRequestSchema.query.validate(
      { from: '2024-02-01T00:00:00.000Z', to: '2024-01-01T00:00:00.000Z' },
      { abortEarly: false, stripUnknown: true },
    );
    expect(result.error).toBeDefined();
  });

  it('acepta un rango válido', () => {
    const result = purchasesRequestSchema.query.validate(
      { from: '2024-01-01T00:00:00.000Z', to: '2024-01-31T23:59:59.999Z' },
      { abortEarly: false, stripUnknown: true },
    );
    expect(result.error).toBeUndefined();
  });
});
