import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { IntegrationError } from '../../src/errors.js';
import { readQuantitySold } from '../../src/adapters/HttpMarket.js';

describe('readQuantitySold', () => {
  it('trata quantitySold ausente como 0', () => {
    expect(readQuantitySold({})).toBe(0);
    expect(readQuantitySold(null)).toBe(0);
  });

  it('acepta un entero válido', () => {
    expect(readQuantitySold({ quantitySold: 2 })).toBe(2);
    expect(readQuantitySold({ quantitySold: 0 })).toBe(0);
  });

  it('lanza si quantitySold no es entero', () => {
    expect(() => readQuantitySold({ quantitySold: '1' })).toThrow(IntegrationError);
    expect(() => readQuantitySold({ quantitySold: 1.5 })).toThrow(IntegrationError);
  });
});
