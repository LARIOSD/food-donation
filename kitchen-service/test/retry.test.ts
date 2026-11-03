import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { AxiosError, type AxiosResponse } from 'axios'
import { isTransientAxiosError } from '../src/adapters/HttpPantry.js'
import { TimeoutError } from '../src/errors.js'
import { withRetry } from '../src/adapters/retry.js'

describe('withRetry', () => {
  it('reintenta un timeout y luego resuelve', async () => {
    let calls = 0
    const result = await withRetry(async () => {
      calls += 1
      if (calls < 3) throw new TimeoutError('timeout')
      return 'ok'
    }, {
      attempts: 3,
      baseDelayMs: 10,
      maxDelayMs: 40,
      isRetryable: (error) => error instanceof TimeoutError,
      sleep: async () => undefined,
    })
    expect(result).toBe('ok')
    expect(calls).toBe(3)
  })

  it('no reintenta un 409', async () => {
    let calls = 0
    const conflict = axiosStatus(409)
    await expect(withRetry(async () => {
      calls += 1
      throw conflict
    }, {
      attempts: 3,
      baseDelayMs: 1,
      maxDelayMs: 1,
      isRetryable: isTransientAxiosError,
      sleep: async () => undefined,
    })).rejects.toBe(conflict)
    expect(calls).toBe(1)
    expect(isTransientAxiosError(axiosStatus(500))).toBe(true)
    expect(isTransientAxiosError(new AxiosError('timeout', 'ECONNABORTED'))).toBe(true)
  })
})

function axiosStatus(status: number): AxiosError {
  const error = new AxiosError('fallo')
  error.response = { status, data: {}, statusText: '', headers: {}, config: {} } as AxiosResponse
  return error
}
