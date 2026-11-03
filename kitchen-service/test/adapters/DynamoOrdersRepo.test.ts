import 'reflect-metadata'
import { describe, expect, it, vi } from 'vitest'
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import type { Order } from '../../src/domain/types.js'
import { ValidationError } from '../../src/errors.js'
import { DynamoOrdersRepo } from '../../src/adapters/DynamoOrdersRepo.js'
import { ORDERS_TYPE_CREATED_AT_INDEX } from '../../src/adapters/orderKeys.js'

type SentCommand = {
  input?: {
    Item?: { createdAt?: string }
    UpdateExpression?: string
    ConditionExpression?: string
    IndexName?: string
  }
}

function fakeDoc() {
  const send = vi.fn(async (_command: SentCommand) => ({}))
  const doc: Pick<DynamoDBDocumentClient, 'send'> = { send: send as DynamoDBDocumentClient['send'] }
  return { send, doc }
}

describe('DynamoOrdersRepo', () => {
  it('no escribe una orden con status inválido', async () => {
    const { doc, send } = fakeDoc()
    const repo = new DynamoOrdersRepo(doc)
    const order = { id: 'ord_1', recipeId: 'r1', status: 'cooked' } as unknown as Order
    await expect(repo.save(order)).rejects.toBeInstanceOf(ValidationError)
    expect(send).not.toHaveBeenCalled()
  })

  it('escribe una orden válida con la hora en que se pidió', async () => {
    const { doc, send } = fakeDoc()
    const repo = new DynamoOrdersRepo(doc)
    await repo.save({ id: 'ord_1', recipeId: 'r1', status: 'queued', createdAt: '2026-01-01T00:00:00.000Z' })
    expect(send).toHaveBeenCalledOnce()
    const command = send.mock.calls[0]?.[0]
    expect(command?.input?.Item?.createdAt).toBe('2026-01-01T00:00:00.000Z')
  })

  it('consulta el GSI type-createdAt en getAll', async () => {
    const send = vi.fn(async () => ({ Items: [] }))
    const repo = new DynamoOrdersRepo({ send: send as DynamoDBDocumentClient['send'] })
    await repo.getAll()
    const command = send.mock.calls[0]?.[0]
    expect(command?.input?.IndexName).toBe(ORDERS_TYPE_CREATED_AT_INDEX)
  })

  it('no pisa createdAt al actualizar el estado', async () => {
    const { doc, send } = fakeDoc()
    const repo = new DynamoOrdersRepo(doc)
    await expect(repo.update(
      { id: 'ord_1', recipeId: 'r1', status: 'preparing', createdAt: '2026-01-01T00:00:00.000Z' },
      'queued',
    )).resolves.toBe(true)
    const command = send.mock.calls[0]?.[0]
    expect(command?.input?.UpdateExpression?.includes('createdAt')).toBe(false)
    expect(command?.input?.ConditionExpression).toBe('#s = :expected')
  })

  it('devuelve false si el estado esperado no coincide', async () => {
    const send = vi.fn(async () => {
      const error = new Error('condition')
      error.name = 'ConditionalCheckFailedException'
      throw error
    })
    const repo = new DynamoOrdersRepo({ send: send as DynamoDBDocumentClient['send'] })
    await expect(repo.update(
      { id: 'ord_1', recipeId: 'r1', status: 'delivered' },
      'preparing',
    )).resolves.toBe(false)
  })

  it('devuelve createdAt cuando el pedido lo tiene', async () => {
    const send = vi.fn(async () => ({
      Item: {
        orderId: 'ord_1',
        recipeId: 'r1',
        status: 'queued',
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    }))
    const repo = new DynamoOrdersRepo({ send: send as DynamoDBDocumentClient['send'] })
    await expect(repo.getById('ord_1')).resolves.toMatchObject({
      id: 'ord_1',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('guarda los id creados y los ya encolados en la clave', async () => {
    const { doc, send } = fakeDoc()
    const repo = new DynamoOrdersRepo(doc)
    await repo.saveIdempotency('key-1', { count: 1, orderIds: ['ord_1'], enqueuedOrderIds: [] })
    const expression = send.mock.calls[0]?.[0]?.input?.UpdateExpression
    expect(expression).toContain('orderIds')
    expect(expression).toContain('enqueuedOrderIds')
    expect(expression).toContain('#count')
  })
})
