export interface QueuePort {
  enqueuePrepare(orderId: string): Promise<void>
}
