export type KitchenPublishedEvent = {
  detailType: string
  detail: Record<string, unknown>
}

export interface KitchenEventPort {
  publish(event: KitchenPublishedEvent): Promise<void>
}
