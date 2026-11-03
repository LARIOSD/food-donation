import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { handleOrderQueue } from '../../../src/presentation/worker/order-worker.js'

describe('handleOrderQueue', () => {
  it('procesa el orderId de un evento SQS', async () => {
    const seen: string[] = []
    await handleOrderQueue({
      Records: [
        { body: JSON.stringify({ orderId: 'ord_fixture' }) },
      ],
    }, async (orderId) => {
      seen.push(orderId)
    })
    expect(seen).toEqual(['ord_fixture'])
  })

  it('lanza si el mensaje es ilegible para mandarlo a la DLQ', async () => {
    await expect(handleOrderQueue({
      Records: [{ body: '{' }],
    }, async () => undefined)).rejects.toBeTruthy()
  })
})
