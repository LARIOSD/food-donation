import 'reflect-metadata'
import { container } from 'tsyringe'
import { BedrockAssistant } from '../../adapters/BedrockAssistant.js'
import { BedrockJourneyDocs } from '../../adapters/BedrockJourneyDocs.js'
import { EventBridgeKitchenEvents } from '../../adapters/EventBridgeKitchenEvents.js'
import { HttpPantry } from '../../adapters/HttpPantry.js'
import { DynamoOrderEventsRepo } from '../../adapters/DynamoOrderEventsRepo.js'
import { DynamoOrdersRepo } from '../../adapters/DynamoOrdersRepo.js'
import { SqsQueue } from '../../adapters/SqsQueue.js'
import { createOrdersDocument } from '../../adapters/dynamoDocument.js'
import type { AssistantPort } from '../../ports/AssistantPort.js'
import type { JourneyDocsPort } from '../../ports/JourneyDocsPort.js'
import type { KitchenEventPort } from '../../ports/KitchenEventPort.js'
import type { OrderEventsRepo, OrdersRepo } from '../../ports/OrdersRepo.js'
import type { PantryPort } from '../../ports/PantryPort.js'
import type { QueuePort } from '../../ports/QueuePort.js'

const sharedDoc = createOrdersDocument()

container.register('OrdersRepo', {
  useFactory: () => new DynamoOrdersRepo(sharedDoc),
})
container.register('OrderEventsRepo', {
  useFactory: () => new DynamoOrderEventsRepo(sharedDoc),
})
container.register('PantryPort', {
  useFactory: () => new HttpPantry(),
})
container.registerSingleton('QueuePort', SqsQueue)
container.registerSingleton('AssistantPort', BedrockAssistant)
container.registerSingleton('JourneyDocsPort', BedrockJourneyDocs)
container.registerSingleton('KitchenEventPort', EventBridgeKitchenEvents)

type KitchenCradle = {
  OrdersRepo: OrdersRepo
  OrderEventsRepo: OrderEventsRepo
  PantryPort: PantryPort
  QueuePort: QueuePort
  AssistantPort: AssistantPort
  JourneyDocsPort: JourneyDocsPort
  KitchenEventPort: KitchenEventPort
}

export function resolve<K extends keyof KitchenCradle>(token: K): KitchenCradle[K] {
  return container.resolve(token) as KitchenCradle[K]
}

export { container }
