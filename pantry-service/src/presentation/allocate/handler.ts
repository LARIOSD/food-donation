import { allocatePlate } from '../../application/allocate.service.js';
import { allocateSchema, isAllocateBody } from '../api/schemas/allocate.schema.js';
import { resolve } from '../api/container.js';
import type { AllocateResult } from '../../domain/types.js';
import { ValidationError } from '../../errors.js';

export async function handler(event: unknown): Promise<AllocateResult> {
  const result = allocateSchema.validate(event, { abortEarly: false, stripUnknown: true });
  if (result.error || !isAllocateBody(result.value)) {
    throw new ValidationError(result.error?.message ?? 'Cuerpo de allocate inválido');
  }
  return allocatePlate(result.value, resolve('InventoryPort'), resolve('MarketPort'), resolve('PantryEventPort'));
}
