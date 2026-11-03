import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { CONFIG } from '../config.js';

export function createDynamoClient(): DynamoDBClient {
  return new DynamoDBClient({
    region: CONFIG.dynamoRegion,
    endpoint: CONFIG.dynamoEndpoint,
    maxAttempts: CONFIG.dynamoMaxAttempts,
    retryMode: 'standard',
  });
}

export function createDocumentClient(client: DynamoDBClient = createDynamoClient()): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
}
