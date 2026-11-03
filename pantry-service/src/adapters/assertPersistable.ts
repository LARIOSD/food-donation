import type { Schema } from 'joi';
import { ValidationError } from '../errors.js';

export function assertPersistable(schema: Schema, value: unknown, item: string): void {
  const { error } = schema.validate(value, { abortEarly: false });
  if (error) throw new ValidationError(error.message, { item });
}
