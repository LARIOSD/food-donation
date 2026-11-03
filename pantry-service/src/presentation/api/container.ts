import 'reflect-metadata';
import { container } from 'tsyringe';
import { EventBridgePantryEvents } from '../../adapters/EventBridgePantryEvents.js';
import { HttpMarket } from '../../adapters/HttpMarket.js';
import { DynamoInventory } from '../../adapters/DynamoInventory.js';
import type { InventoryPort } from '../../ports/InventoryPort.js';
import type { MarketPort } from '../../ports/MarketPort.js';
import type { PantryEventPort } from '../../ports/PantryEventPort.js';

let inventory: DynamoInventory | undefined;

container.register('InventoryPort', {
  useFactory: () => {
    inventory ??= new DynamoInventory();
    return inventory;
  },
});
container.registerSingleton('MarketPort', HttpMarket);
container.registerSingleton('PantryEventPort', EventBridgePantryEvents);

type PantryCradle = {
  InventoryPort: InventoryPort;
  MarketPort: MarketPort;
  PantryEventPort: PantryEventPort;
};

export function resolve<K extends keyof PantryCradle>(token: K): PantryCradle[K] {
  return container.resolve(token) as PantryCradle[K];
}

export { container };


