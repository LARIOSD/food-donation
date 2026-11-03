import axios from 'axios';
import { AppError, IntegrationError, TimeoutError } from '../errors.js';
import type { ErrorContext } from '../errors.js';
import { sleep } from '../sleep.js';

const TIMEOUT_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT']);

export type RetryOptions = {
  attempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  isRetryable: (error: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
};

export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions): Promise<T> {
  const attempts = Math.max(1, options.attempts);
  const waitFn = options.sleep ?? sleep;
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation();
    } catch (error: unknown) {
      lastError = error;
      const remaining = attempts - attempt - 1;
      if (remaining === 0 || !options.isRetryable(error)) throw error;
      const wait = Math.min(Math.max(0, options.maxDelayMs), Math.max(0, options.baseDelayMs) * 2 ** attempt);
      await waitFn(wait);
    }
  }
  throw lastError;
}

export function isTransientAxiosError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  if (error.code !== undefined && TIMEOUT_CODES.has(error.code)) return true;
  if (error.code === 'ECONNRESET' || error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') return true;
  const status = error.response?.status;
  if (status === undefined) return true;
  return status >= 500;
}

export function mapAxiosError(error: unknown, message: string, context: ErrorContext): AppError {
  if (axios.isAxiosError(error) && error.code !== undefined && TIMEOUT_CODES.has(error.code)) {
    return new TimeoutError(message, context);
  }
  const status = axios.isAxiosError(error) ? error.response?.status ?? null : null;
  return new IntegrationError(message, { ...context, status });
}
