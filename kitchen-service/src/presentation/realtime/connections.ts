import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import { DynamoDBDocumentClient, PutCommand, DeleteCommand, ScanCommand } from '@aws-sdk/lib-dynamodb'
import { ApiGatewayManagementApiClient, PostToConnectionCommand } from '@aws-sdk/client-apigatewaymanagementapi'
import { CONFIG } from '../../config.js'
import { logError } from '../../errors.js'
import { envelopeFromEvent, fanOut, type EventBridgeNotification } from './fanout.js'

type SocketEvent = {
  requestContext?: {
    connectionId?: string
    routeKey?: string
  }
}

export async function handleSocket(event: SocketEvent): Promise<{ statusCode: number; body: string }> {
  const connectionId = event.requestContext?.connectionId
  if (!connectionId) return { statusCode: 400, body: 'missing connection' }
  const doc = document()
  if (event.requestContext?.routeKey === '$disconnect') {
    await doc.send(new DeleteCommand({
      TableName: CONFIG.connectionsTable,
      Key: { connectionId },
    }))
  } else {
    const connectedAt = new Date()
    const ttlSeconds = 60 * 60 * 24 * 2
    await doc.send(new PutCommand({
      TableName: CONFIG.connectionsTable,
      Item: {
        connectionId,
        connectedAt: connectedAt.toISOString(),
        ttl: Math.floor(connectedAt.getTime() / 1000) + ttlSeconds,
      },
    }))
  }
  return { statusCode: 200, body: 'ok' }
}

export async function handleNotification(event: EventBridgeNotification): Promise<void> {
  const envelope = envelopeFromEvent(event)
  if (!envelope) return
  if (!CONFIG.websocketManagementEndpoint) {
    throw new Error('WEBSOCKET_MANAGEMENT_ENDPOINT no configurada')
  }
  const doc = document()
  const connectionIds: string[] = []
  let exclusiveStartKey: Record<string, unknown> | undefined
  do {
    const page = await doc.send(new ScanCommand({
      TableName: CONFIG.connectionsTable,
      ProjectionExpression: 'connectionId',
      ExclusiveStartKey: exclusiveStartKey,
    }))
    for (const item of page.Items ?? []) {
      if (typeof item.connectionId === 'string') connectionIds.push(item.connectionId)
    }
    exclusiveStartKey = page.LastEvaluatedKey
  } while (exclusiveStartKey)

  const api = new ApiGatewayManagementApiClient({
    region: CONFIG.region,
    endpoint: CONFIG.websocketManagementEndpoint,
  })
  await fanOut({
    envelope,
    connectionIds,
    async post(connectionId, body) {
      await api.send(new PostToConnectionCommand({ ConnectionId: connectionId, Data: new TextEncoder().encode(body) }))
    },
    async remove(connectionId) {
      await doc.send(new DeleteCommand({
        TableName: CONFIG.connectionsTable,
        Key: { connectionId },
      }))
    },
    onPostError(connectionId, error) {
      logError(error, { connectionId, fanout: envelope.detailType })
    },
  })
}

function document(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(new DynamoDBClient({
    region: CONFIG.dynamo.region,
    endpoint: CONFIG.dynamo.endpoint,
    maxAttempts: CONFIG.dynamo.maxAttempts,
  }), { marshallOptions: { removeUndefinedValues: true } })
}
