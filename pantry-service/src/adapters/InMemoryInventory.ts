import { injectable } from 'tsyringe';
import type { ClaimResult, DecrementResult, InventoryPort, AddPurchaseInput, PurchaseRange } from '../ports/InventoryPort.js';
import { emptyInventory } from '../domain/types.js';
import type { AllocateSuccess, Inventory, PlateItem, PurchaseRecord } from '../domain/types.js';
import { CONFIG } from '../config.js';

@injectable()
export class InMemoryInventory implements InventoryPort {
  private inventory: Inventory;
  private purchases: PurchaseRecord[] = [];
  private allocations = new Map<string, AllocateSuccess>();
  private claims = new Map<string, number>();

  constructor() {
    this.inventory = emptyInventory(CONFIG.initialStock);
  }

  async getAll(): Promise<Inventory> {
    return { ...this.inventory };
  }

  async getPurchases(range?: PurchaseRange): Promise<PurchaseRecord[]> {
    if (!range) return [...this.purchases];
    return this.purchases.filter((purchase) => purchase.at >= range.from && purchase.at <= range.to);
  }

  async addPurchase(input: AddPurchaseInput): Promise<PurchaseRecord> {
    const record: PurchaseRecord = {
      ingredient: input.ingredient,
      quantity: input.quantityRequested,
      quantityBought: input.quantityBought,
      at: new Date().toISOString(),
      suffix: `${this.purchases.length}`,
    };
    this.inventory[input.ingredient] += input.quantityBought;
    this.purchases.push(record);
    return record;
  }

  async findAllocation(orderId: string): Promise<AllocateSuccess | undefined> {
    return this.allocations.get(orderId);
  }

  async tryClaim(orderId: string, ttlSeconds: number): Promise<ClaimResult> {
    const now = Date.now();
    const expiresAt = this.claims.get(orderId);
    if (expiresAt !== undefined && expiresAt > now) return 'busy';
    this.claims.set(orderId, now + ttlSeconds * 1000);
    return 'claimed';
  }

  async releaseClaim(orderId: string): Promise<void> {
    this.claims.delete(orderId);
  }

  hasClaim(orderId: string): boolean {
    const expiresAt = this.claims.get(orderId);
    return expiresAt !== undefined && expiresAt > Date.now();
  }

  async decrementPlate(orderId: string, items: PlateItem[], purchases: PurchaseRecord[]): Promise<DecrementResult> {
    const existing = this.allocations.get(orderId);
    if (existing) return 'already-allocated';
    for (const item of items) {
      if (this.inventory[item.ingredient] < item.quantity) return 'insufficient';
    }
    for (const item of items) {
      this.inventory[item.ingredient] -= item.quantity;
    }
    this.allocations.set(orderId, { ok: true, allocated: items, purchases });
    return 'decremented';
  }
}
