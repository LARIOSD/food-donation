export type RetryOptions = {
  attempts: number
  baseDelayMs: number
  maxDelayMs: number
  isRetryable: (error: unknown) => boolean
  sleep?: (ms: number) => Promise<void>
}

export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions): Promise<T> {
  const attempts = Math.max(1, options.attempts)
  const sleep = options.sleep ?? delay
  let lastError: unknown
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await operation()
    } catch (error: unknown) {
      lastError = error
      const remaining = attempts - attempt - 1
      if (remaining === 0 || !options.isRetryable(error)) throw error
      const wait = Math.min(Math.max(0, options.maxDelayMs), Math.max(0, options.baseDelayMs) * 2 ** attempt)
      await sleep(wait)
    }
  }
  throw lastError
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
