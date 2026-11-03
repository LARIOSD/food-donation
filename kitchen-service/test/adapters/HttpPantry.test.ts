import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HttpPantry } from '../../src/adapters/HttpPantry.js'
import { CONFIG } from '../../src/config.js'
import { IntegrationError } from '../../src/errors.js'

const ITEMS = [{ ingredient: 'tomato' as const, quantity: 1 }]
const ARN = 'arn:aws:lambda:us-east-1:1:function:pantry-allocate'

function fakeLambda() {
  const send = vi.fn()
  return { send, lambda: { send } }
}

describe('HttpPantry.allocate', () => {
  const previous = {
    arn: CONFIG.pantryAllocateFunctionArn,
  }

  beforeEach(() => {
    CONFIG.pantryAllocateFunctionArn = ARN
  })

  afterEach(() => {
    CONFIG.pantryAllocateFunctionArn = previous.arn
  })

  it('no reintenta ante un fallo de red: un solo Invoke', async () => {
    const { send, lambda } = fakeLambda()
    const networkError = Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' })
    send.mockRejectedValue(networkError)
    const pantry = new HttpPantry(lambda)

    await expect(pantry.allocate('ord_1', ITEMS)).rejects.toBeInstanceOf(IntegrationError)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('no reintenta cuando la bodega responde ok: false', async () => {
    const { send, lambda } = fakeLambda()
    send.mockResolvedValue({
      Payload: new TextEncoder().encode(JSON.stringify({ ok: false, missing: ['chicken'] })),
    })
    const pantry = new HttpPantry(lambda)

    await expect(pantry.allocate('ord_1', ITEMS)).resolves.toEqual({
      ok: false,
      missing: ['chicken'],
    })
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('no reintenta cuando la Lambda responde FunctionError', async () => {
    const { send, lambda } = fakeLambda()
    send.mockResolvedValue({
      FunctionError: 'Unhandled',
      Payload: new TextEncoder().encode(JSON.stringify({ errorMessage: 'boom' })),
    })
    const pantry = new HttpPantry(lambda)

    await expect(pantry.allocate('ord_1', ITEMS)).rejects.toBeInstanceOf(IntegrationError)
    expect(send).toHaveBeenCalledTimes(1)
  })
})
