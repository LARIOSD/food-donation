import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda'
import type { InvokeCommandOutput } from '@aws-sdk/client-lambda'
import axios from 'axios'
import { injectable } from 'tsyringe'
import { PANTRY_UNAVAILABLE } from '../domain/messages.js'
import { isIngredient, type IngredientName, type Recipe } from '../domain/types.js'
import type { AllocateResponse, PantryInventory, PantryPort, PantryPurchase } from '../ports/PantryPort.js'
import { CONFIG } from '../config.js'
import { AppError, ConfigError, IntegrationError, TimeoutError, logError } from '../errors.js'
import type { ErrorContext } from '../errors.js'
import { withRetry } from './retry.js'

const TIMEOUT_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT'])
const ALLOCATE_FUNCTION_ENV = 'PANTRY_ALLOCATE_FUNCTION_ARN'

type AllocateLambda = Pick<LambdaClient, 'send'>

@injectable()
export class HttpPantry implements PantryPort {
  private readonly lambda: AllocateLambda

  constructor(lambda?: AllocateLambda) {
    this.lambda = lambda ?? new LambdaClient({
      region: CONFIG.region,
      maxAttempts: 1,
    })
  }

  async allocate(orderId: string, items: Recipe['items']): Promise<AllocateResponse> {
    if (!CONFIG.pantryAllocateFunctionArn) {
      throw new ConfigError('PANTRY_ALLOCATE_FUNCTION_ARN no configurada', { name: ALLOCATE_FUNCTION_ENV })
    }
    try {
      // Un solo Invoke: un timeout o reset no prueba que la bodega no haya descontado.
      return await this.invokeAllocate(orderId, items)
    } catch (error: unknown) {
      throw this.wrap(error, { orderId })
    }
  }

  private async invokeAllocate(orderId: string, items: Recipe['items']): Promise<AllocateResponse> {
    const response = await this.lambda.send(new InvokeCommand({
      FunctionName: CONFIG.pantryAllocateFunctionArn,
      InvocationType: 'RequestResponse',
      Payload: new TextEncoder().encode(JSON.stringify({ orderId, items })),
    })) as InvokeCommandOutput
    if (response.FunctionError) {
      throw new IntegrationError(PANTRY_UNAVAILABLE, { orderId, functionError: response.FunctionError })
    }
    return readAllocate(decodePayload(response.Payload), items, orderId)
  }

  async getInventory(): Promise<PantryInventory> {
    try {
      const response = await this.request(
        () => axios.get(`${CONFIG.pantryUrl}/inventory`, {
          timeout: CONFIG.pantryTimeoutMs,
          validateStatus: (status) => status < 500,
        }),
      )
      if (response.status >= 400) {
        throw new IntegrationError(PANTRY_UNAVAILABLE, { status: response.status })
      }
      return readInventory(response.data)
    } catch (error: unknown) {
      throw this.wrap(error)
    }
  }

  async getPurchases(): Promise<PantryPurchase[]> {
    return this.fetchPurchases()
  }

  async getPurchasesBetween(from: string, to: string): Promise<PantryPurchase[]> {
    return this.fetchPurchases({ from, to })
  }

  private async fetchPurchases(range?: { from: string; to: string }): Promise<PantryPurchase[]> {
    try {
      const response = await this.request(
        () => axios.get(`${CONFIG.pantryUrl}/purchases`, {
          params: range,
          timeout: CONFIG.pantryTimeoutMs,
          validateStatus: (status) => status < 500,
        }),
      )
      if (response.status >= 400) {
        throw new IntegrationError(PANTRY_UNAVAILABLE, { status: response.status })
      }
      return readPurchaseList(response.data)
    } catch (error: unknown) {
      throw this.wrap(error)
    }
  }

  private async request<T>(operation: () => Promise<T>): Promise<T> {
    return withRetry(operation, {
      attempts: CONFIG.retry.attempts,
      baseDelayMs: CONFIG.retry.baseDelayMs,
      maxDelayMs: CONFIG.retry.maxDelayMs,
      isRetryable: isTransientAxiosError,
    })
  }

  private wrap(error: unknown, context: ErrorContext = {}): AppError {
    if (error instanceof AppError) {
      logError(error, context)
      return error
    }
    const wrapped = mapAxiosError(error, PANTRY_UNAVAILABLE, context)
    logError(wrapped, context)
    return wrapped
  }
}

export function isTransientAxiosError(error: unknown): boolean {
  if (!axios.isAxiosError(error)) return false
  if (error.code !== undefined && TIMEOUT_CODES.has(error.code)) return true
  if (error.code === 'ECONNRESET' || error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') return true
  const status = error.response?.status
  if (status === undefined) return true
  return status >= 500
}

export function mapAxiosError(error: unknown, message: string, context: ErrorContext): AppError {
  if (axios.isAxiosError(error) && error.code !== undefined && TIMEOUT_CODES.has(error.code)) {
    return new TimeoutError(message, context)
  }
  const status = axios.isAxiosError(error) ? error.response?.status ?? null : null
  return new IntegrationError(message, { ...context, status })
}

function decodePayload(payload: Uint8Array | undefined): unknown {
  if (!payload || payload.byteLength === 0) return undefined
  const text = new TextDecoder().decode(payload)
  return JSON.parse(text) as unknown
}

function readAllocate(data: unknown, items: Recipe['items'], orderId: string): AllocateResponse {
  if (typeof data !== 'object' || data === null || !('ok' in data)) {
    throw new IntegrationError(PANTRY_UNAVAILABLE, { orderId })
  }
  if (data.ok === false) return { ok: false, missing: readMissing(data) }
  if (data.ok === true) return { ok: true, allocated: items, purchases: readPurchaseList(data) }
  throw new IntegrationError(PANTRY_UNAVAILABLE, { orderId })
}

function readMissing(data: unknown): IngredientName[] {
  if (typeof data !== 'object' || data === null || !('missing' in data) || !Array.isArray(data.missing)) return []
  return data.missing.filter(isIngredient)
}

function readPurchaseList(data: unknown): PantryPurchase[] {
  if (typeof data !== 'object' || data === null || !('purchases' in data) || !Array.isArray(data.purchases)) return []
  return readPurchaseEntries(data.purchases)
}

function readPurchaseEntries(entries: unknown[]): PantryPurchase[] {
  const purchases: PantryPurchase[] = []
  for (const entry of entries) {
    if (typeof entry !== 'object' || entry === null) continue
    if (!('ingredient' in entry) || !('quantityBought' in entry) || !('at' in entry)) continue
    if (!isIngredient(entry.ingredient) || typeof entry.quantityBought !== 'number' || typeof entry.at !== 'string') continue
    const quantity = 'quantity' in entry && typeof entry.quantity === 'number' ? entry.quantity : entry.quantityBought
    purchases.push({ ingredient: entry.ingredient, quantity, quantityBought: entry.quantityBought, at: entry.at })
  }
  return purchases
}

function readInventory(data: unknown): PantryInventory {
  if (typeof data !== 'object' || data === null || !('inventory' in data)) return {}
  if (typeof data.inventory !== 'object' || data.inventory === null) return {}
  const inventory: PantryInventory = {}
  for (const [key, value] of Object.entries(data.inventory)) {
    if (typeof value === 'number') inventory[key] = value
  }
  return inventory
}
