import 'reflect-metadata'
import { describe, expect, it } from 'vitest'
import { parseQueueMessage } from '../../src/adapters/SqsQueue.js'

describe('parseQueueMessage', () => {
  it('acepta un body con orderId', () => {
    expect(parseQueueMessage(JSON.stringify({ orderId: 'ord_1' }))).toEqual({
      kind: 'prepare',
      orderId: 'ord_1',
    })
  })

  it('descarta JSON inválido', () => {
    expect(parseQueueMessage('{')).toEqual({
      kind: 'discard',
      reason: 'Mensaje SQS con JSON inválido',
    })
  })

  it('descarta un body sin orderId', () => {
    expect(parseQueueMessage(JSON.stringify({}))).toEqual({
      kind: 'discard',
      reason: 'Mensaje SQS sin orderId',
    })
  })
})
