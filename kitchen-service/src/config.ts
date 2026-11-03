function intFromEnv(name: string, fallback: number, min = 1, max = 1_000_000): number {
  const raw = process.env[name]
  if (raw === undefined || raw.trim() === '') return fallback
  const value = Number(raw)
  if (!Number.isInteger(value) || value < min || value > max) return fallback
  return value
}

export const CONFIG = {
  port: intFromEnv('PORT', 3002),
  region: process.env.AWS_REGION || 'us-east-1',
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:8080')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
  pantryUrl: process.env.PANTRY_URL ?? 'http://localhost:3001',
  pantryAllocateFunctionArn: process.env.PANTRY_ALLOCATE_FUNCTION_ARN ?? '',
  pantryTimeoutMs: intFromEnv('PANTRY_TIMEOUT_MS', 30000),
  maxOrderCount: intFromEnv('MAX_ORDER_COUNT', 1000),
  eventBusName: process.env.EVENT_BUS_NAME || 'default',
  bedrockModelId: process.env.BEDROCK_MODEL_ID || 'amazon.nova-lite-v1:0',
  knowledgeBaseId: process.env.JOURNEY_KNOWLEDGE_BASE_ID ?? '',
  journeyDataSourceId: process.env.JOURNEY_DATA_SOURCE_ID ?? '',
  manualBucket: process.env.MANUAL_BUCKET ?? '',
  connectionsTable: process.env.CONNECTIONS_TABLE || 'kitchen-connections',
  websocketManagementEndpoint: process.env.WEBSOCKET_MANAGEMENT_ENDPOINT ?? '',
  retry: {
    attempts: intFromEnv('RETRY_ATTEMPTS', 3),
    baseDelayMs: intFromEnv('RETRY_BASE_DELAY_MS', 200),
    maxDelayMs: intFromEnv('RETRY_MAX_DELAY_MS', 2000),
  },
  sqs: {
    ordersQueueUrl: process.env.SQS_ORDERS_QUEUE_URL,
    region: process.env.SQS_REGION || process.env.AWS_REGION || 'us-east-1',
    endpoint: process.env.SQS_ENDPOINT || undefined,
    maxAttempts: intFromEnv('SQS_MAX_ATTEMPTS', 3),
  },
  dynamo: {
    ordersTable: process.env.KITCHEN_ORDERS_TABLE || 'kitchen-orders',
    region: process.env.AWS_REGION || 'us-east-1',
    endpoint: process.env.DYNAMO_ENDPOINT || undefined,
    maxAttempts: intFromEnv('DYNAMO_MAX_ATTEMPTS', 3),
    tableReadyAttempts: intFromEnv('DYNAMO_TABLE_READY_ATTEMPTS', 30),
    tableReadyDelayMs: intFromEnv('DYNAMO_TABLE_READY_DELAY_MS', 1000),
  },
}
