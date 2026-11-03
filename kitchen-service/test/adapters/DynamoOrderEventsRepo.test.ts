import 'reflect-metadata'
import { describe, expect, it, vi } from 'vitest'
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import type { OrderEvent } from '../../src/ports/OrdersRepo.js'
import { ValidationError } from '../../src/errors.js'
import { DynamoOrderEventsRepo } from '../../src/adapters/DynamoOrderEventsRepo.js'

type SentCommand = {
  input?: {
    Item?: { SK?: string }
    ConditionExpression?: string
  }
}

function fakeDoc() {
  const send = vi.fn(async (_command: SentCommand) => ({}))
  const doc: Pick<DynamoDBDocumentClient, 'send'> = { send: send as DynamoDBDocumentClient['send'] }
  return { send, doc }
}

describe('DynamoOrderEventsRepo', () => {
  it('persiste el evento con SK determinista', async () => {
    const { doc, send } = fakeDoc()
    const repo = new DynamoOrderEventsRepo(doc)
    const event: OrderEvent = {
      orderId: 'ord_1',
      at: '2026-01-01T00:00:00.000Z',
      type: 'allocated',
      data: { items: [{ ingredient: 'tomato', quantity: 1 }] },
    }
    await expect(repo.append(event)).resolves.toBe(true)
    expect(send).toHaveBeenCalledOnce()
    expect(send.mock.calls[0]?.[0]?.input?.Item?.SK).toBe('EVENT#allocated')
  })

  it('usa SK por ingrediente en purchased', async () => {
    const { doc, send } = fakeDoc()
    const repo = new DynamoOrderEventsRepo(doc)
    await repo.append({
      orderId: 'ord_1',
      at: '2026-01-01T00:00:00.000Z',
      type: 'purchased',
      data: { ingredient: 'chicken', quantityBought: 5 },
    })
    expect(send.mock.calls[0]?.[0]?.input?.Item?.SK).toBe('EVENT#purchased#chicken')
  })

  it('no escribe un evento inválido', async () => {
    const { doc, send } = fakeDoc()
    const repo = new DynamoOrderEventsRepo(doc)
    const event = { orderId: '', at: 'ayer', type: 'queued' } as OrderEvent
    await expect(repo.append(event)).rejects.toBeInstanceOf(ValidationError)
    expect(send).not.toHaveBeenCalled()
  })

  it('devuelve false si el evento ya existe', async () => {
    const send = vi.fn(async () => {
      const error = new Error('condition')
      error.name = 'ConditionalCheckFailedException'
      throw error
    })
    const repo = new DynamoOrderEventsRepo({ send: send as DynamoDBDocumentClient['send'] })
    await expect(repo.append({
      orderId: 'ord_1',
      at: '2026-01-01T00:00:00.000Z',
      type: 'delivered',
    })).resolves.toBe(false)
  })
})
