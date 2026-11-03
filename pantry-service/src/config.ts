function intFromEnv(name: string, fallback: number, min = 1, max = 1_000_000): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) return fallback;
  return value;
}

export const CONFIG = {
  port: intFromEnv('PORT', 3001),
  initialStock: intFromEnv('INITIAL_STOCK', 5),
  marketUrl: process.env.MARKET_URL ?? 'https://recruitment.alegra.com/api/farmers-market/buy',
  marketTimeoutMs: intFromEnv('MARKET_TIMEOUT_MS', 8000),
  maxPurchaseAttempts: intFromEnv('MAX_PURCHASE_ATTEMPTS', 10),
  eventBusName: process.env.EVENT_BUS_NAME || 'default',
  eventRegion: process.env.AWS_REGION || process.env.DYNAMO_REGION || 'us-east-1',
  retry: {
    attempts: intFromEnv('RETRY_ATTEMPTS', 3),
    baseDelayMs: intFromEnv('RETRY_BASE_DELAY_MS', 200),
    maxDelayMs: intFromEnv('RETRY_MAX_DELAY_MS', 2000),
  },
  dynamoTable: process.env.PANTRY_TABLE || 'pantry',
  dynamoRegion: process.env.DYNAMO_REGION ?? 'us-east-1',
  dynamoEndpoint: process.env.DYNAMO_ENDPOINT || undefined,
  dynamoMaxAttempts: intFromEnv('DYNAMO_MAX_ATTEMPTS', 3),
  tableReadyAttempts: intFromEnv('DYNAMO_TABLE_READY_ATTEMPTS', 30),
  tableReadyDelayMs: intFromEnv('DYNAMO_TABLE_READY_DELAY_MS', 1000),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:8080')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0),
};
