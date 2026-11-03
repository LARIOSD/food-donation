import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createBufferedResponse, type HttpRequest } from '../../../../src/presentation/api/http.js';

const { getAll } = vi.hoisted(() => ({
  getAll: vi.fn(async () => ({ tomato: 2 })),
}));

vi.mock('../../../../src/presentation/api/container.js', () => ({
  resolve: (token: string) => {
    if (token === 'InventoryPort') return { getAll };
    return {};
  },
}));

const { getInventory } = await import('../../../../src/presentation/api/handlers/inventory.js');

function request(): HttpRequest {
  return {
    method: 'GET',
    path: '/inventory',
    params: {},
    query: {},
    body: {},
    header() {
      return undefined;
    },
    on() {
      return undefined;
    },
  };
}

describe('getInventory', () => {
  beforeEach(() => {
    getAll.mockClear();
  });

  it('lee el inventario con getAll y no usa caché', async () => {
    const res = createBufferedResponse();
    await getInventory(request(), res);
    expect(getAll).toHaveBeenCalledOnce();
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.snapshot().body)).toEqual({ inventory: { tomato: 2 } });
  });
});
