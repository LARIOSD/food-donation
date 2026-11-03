import type {
  AllocateSuccess,
  IngredientName,
  Inventory,
  PlateItem,
  PurchaseRecord,
} from '../domain/types.js';

export type DecrementResult = 'decremented' | 'already-allocated' | 'insufficient' | 'conflict';

export type AddPurchaseInput = {
  ingredient: IngredientName;
  quantityRequested: number;
  quantityBought: number;
};

export type ClaimResult = 'claimed' | 'busy';

export type PurchaseRange = {
  from: string;
  to: string;
};

export interface InventoryPort {
  getAll(): Promise<Inventory>;
  getPurchases(range?: PurchaseRange): Promise<PurchaseRecord[]>;
  addPurchase(input: AddPurchaseInput): Promise<PurchaseRecord>;
  findAllocation(orderId: string): Promise<AllocateSuccess | undefined>;
  tryClaim(orderId: string, ttlSeconds: number): Promise<ClaimResult>;
  releaseClaim(orderId: string): Promise<void>;
  decrementPlate(orderId: string, items: PlateItem[], purchases: PurchaseRecord[]): Promise<DecrementResult>;
}
