import axios from 'axios';
import { injectable } from 'tsyringe';
import type { MarketPort } from '../ports/MarketPort.js';
import type { IngredientName } from '../domain/types.js';
import { CONFIG } from '../config.js';
import { AppError, IntegrationError, logError } from '../errors.js';
import { mapAxiosError, withRetry } from './retry.js';

const PRE_RESPONSE_CODES = new Set(['ENOTFOUND', 'ECONNREFUSED']);

@injectable()
export class HttpMarket implements MarketPort {
  async buy(ingredient: IngredientName): Promise<number> {
    const url = `${CONFIG.marketUrl}?ingredient=${ingredient}`;
    try {
      const marketRes = await withRetry(
        () => axios.get(url, { timeout: CONFIG.marketTimeoutMs }),
        {
          attempts: CONFIG.retry.attempts,
          baseDelayMs: CONFIG.retry.baseDelayMs,
          maxDelayMs: CONFIG.retry.maxDelayMs,
          isRetryable: isPreResponseMarketError,
        },
      );
      const data: unknown = marketRes.data;
      return readQuantitySold(data);
    } catch (error: unknown) {
      if (error instanceof AppError) {
        logError(error, { ingredient });
        throw error;
      }
      const wrapped = mapAxiosError(error, 'Plaza de mercado no disponible', { ingredient });
      logError(wrapped, { ingredient });
      throw wrapped;
    }
  }
}

export function isPreResponseMarketError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false;
  return error.code !== undefined && PRE_RESPONSE_CODES.has(error.code);
}

export function readQuantitySold(data: unknown): number {
  if (typeof data !== 'object' || data === null || !('quantitySold' in data)) return 0;
  const sold = data.quantitySold;
  if (typeof sold !== 'number' || !Number.isInteger(sold)) {
    throw new IntegrationError('Respuesta de plaza con quantitySold inválido');
  }
  return sold;
}
