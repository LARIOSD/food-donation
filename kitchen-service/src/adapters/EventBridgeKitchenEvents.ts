import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge'
import { injectable } from 'tsyringe'
import { CONFIG } from '../config.js'
import { KITCHEN_EVENT_SOURCE } from '../domain/kitchenEvents.js'
import { IntegrationError } from '../errors.js'
import type { KitchenEventPort, KitchenPublishedEvent } from '../ports/KitchenEventPort.js'

@injectable()
export class EventBridgeKitchenEvents implements KitchenEventPort {
  private readonly events = new EventBridgeClient({ region: CONFIG.region })

  async publish(event: KitchenPublishedEvent): Promise<void> {
    const result = await this.events.send(new PutEventsCommand({
      Entries: [{
        EventBusName: CONFIG.eventBusName,
        Source: KITCHEN_EVENT_SOURCE,
        DetailType: event.detailType,
        Detail: JSON.stringify(event.detail),
      }],
    }))
    if ((result.FailedEntryCount ?? 0) > 0) {
      throw new IntegrationError('No se pudo publicar el evento de la orden', { detailType: event.detailType })
    }
  }
}
