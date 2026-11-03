import { describe, expect, it } from 'vitest'
import { envelopeFromEvent, fanOut } from '../../../src/presentation/realtime/fanout.js'

describe('fanOut', () => {
  it('borra el connectionId cuando PostToConnection responde 410', async () => {
    const removed: string[] = []
    const posted: string[] = []
    const envelope = envelopeFromEvent({
      id: 'evt-1',
      'detail-type': 'order.preparing',
      detail: { id: 'ord_1#preparing', orderId: 'ord_1' },
    })
    expect(envelope?.id).toBe('ord_1#preparing')
    if (!envelope) throw new Error('missing envelope')

    await fanOut({
      envelope,
      connectionIds: ['gone', 'live'],
      async post(connectionId) {
        posted.push(connectionId)
        if (connectionId === 'gone') {
          const error = new Error('gone')
          error.name = 'GoneException'
          throw error
        }
      },
      async remove(connectionId) {
        removed.push(connectionId)
      },
    })

    expect(posted).toEqual(['gone', 'live'])
    expect(removed).toEqual(['gone'])
  })

  it('aísla un error de post que no es 410', async () => {
    const errors: string[] = []
    const envelope = envelopeFromEvent({
      id: 'evt-2',
      'detail-type': 'order.delivered',
      detail: { id: 'ord_2#delivered', orderId: 'ord_2' },
    })
    if (!envelope) throw new Error('missing envelope')

    await fanOut({
      envelope,
      connectionIds: ['bad', 'ok'],
      async post(connectionId) {
        if (connectionId === 'bad') throw new Error('throttle')
      },
      async remove() {
        throw new Error('should not remove')
      },
      onPostError(connectionId) {
        errors.push(connectionId)
      },
    })

    expect(errors).toEqual(['bad'])
  })
})
