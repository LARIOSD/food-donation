import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { allocatePlate } from '../../src/application/allocate.service.js';
import { InMemoryInventory } from '../../src/adapters/InMemoryInventory.js';
import type { IngredientName, Inventory, PlateItem, PurchaseRecord } from '../../src/domain/types.js';
import { emptyInventory } from '../../src/domain/types.js';
import { IntegrationError } from '../../src/errors.js';
import type { DecrementResult, InventoryPort } from '../../src/ports/InventoryPort.js';
import type { MarketPort } from '../../src/ports/MarketPort.js';

class ScriptedMarket implements MarketPort {
  constructor(private readonly sold: Partial<Record<IngredientName, number[]>>) {}

  async buy(ingredient: IngredientName): Promise<number> {
    const queue = this.sold[ingredient] ?? [0];
    const next = queue.shift();
    return next ?? 0;
  }
}

class ContentionInventory implements InventoryPort {
  calls = 0;

  constructor(
    private readonly results: DecrementResult[],
    private readonly stock: Inventory = emptyInventory(5),
  ) {}

  async getAll(): Promise<Inventory> {
    return { ...this.stock };
  }

  async getPurchases(): Promise<PurchaseRecord[]> {
    return [];
  }

  async addPurchase(): Promise<PurchaseRecord> {
    throw new Error('not used');
  }

  async findAllocation(): Promise<undefined> {
    return undefined;
  }

  async tryClaim(): Promise<'claimed'> {
    return 'claimed';
  }

  async releaseClaim(): Promise<void> {}

  async decrementPlate(): Promise<DecrementResult> {
    const result = this.results[this.calls] ?? 'insufficient';
    this.calls += 1;
    return result;
  }
}

function plate(items: PlateItem[]) {
  return { orderId: 'ord-1', items };
}

describe('allocatePlate', () => {
  it('no descuenta dos veces el mismo orderId', async () => {
    const inventory = new InMemoryInventory();
    const market = new ScriptedMarket({});
    const before = (await inventory.getAll()).tomato;
    const first = await allocatePlate(
      { orderId: 'ord-repeat', items: [{ ingredient: 'tomato', quantity: 1 }] },
      inventory,
      market,
    );
    const second = await allocatePlate(
      { orderId: 'ord-repeat', items: [{ ingredient: 'tomato', quantity: 1 }] },
      inventory,
      market,
    );
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect((await inventory.getAll()).tomato).toBe(before - 1);
  });

  it('no descuenta ningún ingrediente si la plaza no vende uno', async () => {
    const inventory = new InMemoryInventory();
    const before = await inventory.getAll();
    const market = new ScriptedMarket({ chicken: [0] });

    const result = await allocatePlate(
      plate([
        { ingredient: 'tomato', quantity: 1 },
        { ingredient: 'chicken', quantity: 6 },
      ]),
      inventory,
      market,
    );

    expect(result).toEqual({ ok: false, missing: ['chicken'] });
    expect(await inventory.getAll()).toEqual(before);
  });

  it('conserva lo comprado y no descuenta el plato si el siguiente ingrediente falta', async () => {
    const inventory = new InMemoryInventory();
    const market = new ScriptedMarket({ tomato: [2], chicken: [0] });
    const beforeChicken = (await inventory.getAll()).chicken;

    const result = await allocatePlate(
      plate([
        { ingredient: 'tomato', quantity: 6 },
        { ingredient: 'chicken', quantity: 6 },
      ]),
      inventory,
      market,
    );

    const after = await inventory.getAll();
    expect(result.ok).toBe(false);
    expect(after.tomato).toBe(7);
    expect(after.chicken).toBe(beforeChicken);
    expect((await inventory.getPurchases()).map((purchase) => purchase.ingredient)).toEqual(['tomato']);
  });

  it('descuenta todos los ingredientes cuando hay saldo', async () => {
    const inventory = new InMemoryInventory();
    const market = new ScriptedMarket({});

    const result = await allocatePlate(
      plate([
        { ingredient: 'rice', quantity: 2 },
        { ingredient: 'onion', quantity: 1 },
      ]),
      inventory,
      market,
    );

    const after = await inventory.getAll();
    expect(result.ok).toBe(true);
    expect(after.rice).toBe(3);
    expect(after.onion).toBe(4);
  });

  it('suma compras parciales y descuenta la cantidad del plato una sola vez', async () => {
    const inventory = new InMemoryInventory();
    const market = new ScriptedMarket({ meat: [1, 2] });

    const result = await allocatePlate(plate([{ ingredient: 'meat', quantity: 8 }]), inventory, market);

    expect(result.ok).toBe(true);
    expect((await inventory.getAll()).meat).toBe(0);
    expect(await inventory.getPurchases()).toHaveLength(2);
  });

  it('no vuelve a descontar el mismo orderId', async () => {
    const inventory = new InMemoryInventory();
    const market = new ScriptedMarket({});
    const request = plate([{ ingredient: 'lemon', quantity: 1 }]);

    await allocatePlate(request, inventory, market);
    await allocatePlate(request, inventory, market);

    expect((await inventory.getAll()).lemon).toBe(4);
  });

  it('deja el plato sin descuento cuando dos pedidos compiten y la plaza no repone', async () => {
    const inventory = new InMemoryInventory();
    const market = new ScriptedMarket({ cheese: [0] });
    const first = allocatePlate({ orderId: 'a', items: [{ ingredient: 'cheese', quantity: 5 }] }, inventory, market);
    const second = allocatePlate({ orderId: 'b', items: [{ ingredient: 'cheese', quantity: 5 }] }, inventory, market);
    const results = await Promise.all([first, second]);
    const successes = results.filter((result) => result.ok);

    expect(successes).toHaveLength(1);
    expect((await inventory.getAll()).cheese).toBe(0);
  });

  it('no inventa missing si el stock alcanza pero el descuento sigue en contención', async () => {
    const inventory = new ContentionInventory(Array.from({ length: 12 }, () => 'insufficient' as const));
    const market = new ScriptedMarket({});
    await expect(
      allocatePlate(plate([{ ingredient: 'tomato', quantity: 1 }]), inventory, market),
    ).rejects.toBeInstanceOf(IntegrationError);
  });

  it('descuenta en el intento final si el stock alcanza tras agotar reintentos', async () => {
    const results: DecrementResult[] = [
      ...Array.from({ length: 10 }, () => 'insufficient' as const),
      'decremented',
    ];
    const inventory = new ContentionInventory(results);
    const market = new ScriptedMarket({});
    const result = await allocatePlate(plate([{ ingredient: 'tomato', quantity: 1 }]), inventory, market);
    expect(result.ok).toBe(true);
    expect(inventory.calls).toBe(11);
  });

  it('no compra si otra orden ya repuso el saldo', async () => {
    const inventory = new InMemoryInventory();
    await inventory.addPurchase({ ingredient: 'tomato', quantityRequested: 1, quantityBought: 1 });
    let buys = 0;
    const market: MarketPort = {
      async buy() {
        buys += 1;
        return 1;
      },
    };
    const before = (await inventory.getAll()).tomato;
    const result = await allocatePlate(
      plate([{ ingredient: 'tomato', quantity: before }]),
      inventory,
      market,
    );
    expect(result.ok).toBe(true);
    expect(buys).toBe(0);
  });

  it('libera el claim cuando el plato falta y permite reintentar el mismo orderId', async () => {
    const inventory = new InMemoryInventory();
    const market = new ScriptedMarket({ chicken: [0, 1] });
    const request = plate([{ ingredient: 'chicken', quantity: 6 }]);

    const first = await allocatePlate(request, inventory, market);
    expect(first).toEqual({ ok: false, missing: ['chicken'] });
    expect(inventory.hasClaim('ord-1')).toBe(false);

    const second = await allocatePlate(request, inventory, market);
    expect(second.ok).toBe(true);
  });
});
