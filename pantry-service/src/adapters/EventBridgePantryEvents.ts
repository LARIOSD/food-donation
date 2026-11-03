import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { injectable } from 'tsyringe';
import { CONFIG } from '../config.js';
import { IntegrationError } from '../errors.js';
import { PANTRY_EVENT_SOURCE, type PantryEventPort, type PantryPublishedEvent } from '../ports/PantryEventPort.js';

@injectable()
export class EventBridgePantryEvents implements PantryEventPort {
  private readonly events = new EventBridgeClient({ region: CONFIG.eventRegion });

  async publish(event: PantryPublishedEvent): Promise<void> {
    const result = await this.events.send(new PutEventsCommand({
      Entries: [{
        EventBusName: CONFIG.eventBusName,
        Source: PANTRY_EVENT_SOURCE,
        DetailType: event.detailType,
        Detail: JSON.stringify(event.detail),
      }],
    }));
    if ((result.FailedEntryCount ?? 0) > 0) {
      throw new IntegrationError('No se pudo publicar el evento de bodega', { detailType: event.detailType });
    }
  }
}
