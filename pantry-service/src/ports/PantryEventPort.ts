export const PANTRY_EVENT_SOURCE = 'pantry.inventory';

export type PantryPublishedEvent = {
  detailType: 'inventory.changed' | 'purchase.recorded';
  detail: Record<string, unknown>;
};

export interface PantryEventPort {
  publish(event: PantryPublishedEvent): Promise<void>;
}
