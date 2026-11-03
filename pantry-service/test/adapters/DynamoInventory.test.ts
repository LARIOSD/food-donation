import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { IngredientName } from '../../src/domain/types.js';
import { IntegrationError, ValidationError } from '../../src/errors.js';
import { DynamoInventory } from '../../src/adapters/DynamoInventory.js';

function fakeDoc() {
  const send = vi.fn(async () => ({}));
  const doc: Pick<DynamoDBDocumentClient, 'send'> = { send: send as DynamoDBDocumentClient['send'] };
  return { send, doc };
}

describe('DynamoInventory', () => {
  it('no escribe una compra con ingrediente inválido', async () => {
    const { doc, send } = fakeDoc();
    const repo = new DynamoInventory(doc);
    await expect(repo.addPurchase({
      ingredient: 'bread' as IngredientName,
      quantityRequested: 1,
      quantityBought: 1,
    })).rejects.toBeInstanceOf(ValidationError);
    expect(send).not.toHaveBeenCalled();
  });

  it('escribe una compra válida', async () => {
    const { doc, send } = fakeDoc();
    const repo = new DynamoInventory(doc);
    await repo.addPurchase({ ingredient: 'tomato', quantityRequested: 2, quantityBought: 1 });
    expect(send).toHaveBeenCalledOnce();
  });

  it('no descuenta un plato con cantidad inválida', async () => {
    const { doc, send } = fakeDoc();
    const repo = new DynamoInventory(doc);
    await expect(repo.decrementPlate('ord_1', [{ ingredient: 'tomato', quantity: 0 }], []))
      .rejects.toBeInstanceOf(ValidationError);
    expect(send).not.toHaveBeenCalled();
  });

  it('borra el claim al liberarlo', async () => {
    const { doc, send } = fakeDoc();
    const repo = new DynamoInventory(doc);
    await repo.releaseClaim('ord_1');
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0]?.input).toMatchObject({
      Key: { PK: 'ORDER#ord_1', SK: 'CLAIM' },
    });
  });

  it('descuenta un plato cuando las compras traen suffix', async () => {
    const { doc, send } = fakeDoc();
    const repo = new DynamoInventory(doc);
    const result = await repo.decrementPlate(
      'ord_1',
      [{ ingredient: 'tomato', quantity: 2 }],
      [{
        ingredient: 'tomato',
        quantity: 1,
        quantityBought: 1,
        at: '2024-01-01T00:00:00.000Z',
        suffix: 'abc123',
      }],
    );
    expect(result).toBe('decremented');
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]?.[0]?.input?.TransactItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          Update: expect.objectContaining({
            ExpressionAttributeValues: expect.objectContaining({ ':dec': 2 }),
          }),
        }),
        expect.objectContaining({
          Put: expect.objectContaining({
            Item: expect.objectContaining({
              purchases: [
                expect.objectContaining({ suffix: 'abc123' }),
              ],
            }),
          }),
        }),
      ]),
    );
  });

  it('trata TransactionConflict como conflict', async () => {
    const { doc, send } = fakeDoc();
    send.mockRejectedValueOnce(new TransactionCanceledException({
      message: 'conflict',
      $metadata: {},
      CancellationReasons: [
        { Code: 'None' },
        { Code: 'TransactionConflict' },
      ],
    }));
    const repo = new DynamoInventory(doc);
    const result = await repo.decrementPlate('ord_1', [{ ingredient: 'tomato', quantity: 1 }], []);
    expect(result).toBe('conflict');
  });

  it('reintenta UnprocessedKeys y completa el inventario', async () => {
    const { doc, send } = fakeDoc();
    send
      .mockResolvedValueOnce({
        Responses: {
          pantry: [{ ingredient: 'tomato', quantity: 5 }],
        },
        UnprocessedKeys: {
          pantry: { Keys: [{ PK: 'ING#chicken', SK: 'STOCK' }] },
        },
      })
      .mockResolvedValueOnce({
        Responses: {
          pantry: [{ ingredient: 'chicken', quantity: 3 }],
        },
      });
    const repo = new DynamoInventory(doc);
    const inventory = await repo.getAll();
    expect(inventory.tomato).toBe(5);
    expect(inventory.chicken).toBe(3);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('falla si UnprocessedKeys no se agotan', async () => {
    const { doc, send } = fakeDoc();
    send.mockResolvedValue({
      Responses: { pantry: [] },
      UnprocessedKeys: {
        pantry: { Keys: [{ PK: 'ING#tomato', SK: 'STOCK' }] },
      },
    });
    const repo = new DynamoInventory(doc);
    await expect(repo.getAll()).rejects.toBeInstanceOf(IntegrationError);
  });

  it('pagina el Query del índice de compras', async () => {
    const { doc, send } = fakeDoc();
    send
      .mockResolvedValueOnce({
        Items: [{
          ingredient: 'tomato',
          quantityRequested: 2,
          quantityBought: 1,
          at: '2024-01-01T00:00:00.000Z',
        }],
        LastEvaluatedKey: { type: 'Purchase', at: '2024-01-01T00:00:00.000Z' },
      })
      .mockResolvedValueOnce({
        Items: [{
          ingredient: 'chicken',
          quantityRequested: 1,
          quantityBought: 1,
          at: '2024-01-02T00:00:00.000Z',
        }],
      });
    const repo = new DynamoInventory(doc);
    const purchases = await repo.getPurchases();
    expect(purchases).toHaveLength(2);
    expect(purchases.map((purchase) => purchase.ingredient)).toEqual(['tomato', 'chicken']);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0]?.[0]?.input).toMatchObject({ IndexName: 'purchases-by-at' });
  });

  it('consulta compras por rango en el índice', async () => {
    const { doc, send } = fakeDoc();
    send.mockResolvedValueOnce({ Items: [] });
    const repo = new DynamoInventory(doc);
    await repo.getPurchases({
      from: '2024-01-01T00:00:00.000Z',
      to: '2024-01-31T23:59:59.999Z',
    });
    expect(send.mock.calls[0]?.[0]?.input).toMatchObject({
      IndexName: 'purchases-by-at',
      KeyConditionExpression: '#t = :purchase AND #at BETWEEN :from AND :to',
      ExpressionAttributeValues: {
        ':purchase': 'Purchase',
        ':from': '2024-01-01T00:00:00.000Z',
        ':to': '2024-01-31T23:59:59.999Z',
      },
    });
  });
});
