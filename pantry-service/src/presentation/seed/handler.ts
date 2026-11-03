import { CONFIG } from '../../config.js';
import { seedMissingStock } from '../../adapters/ensurePantry.js';
import { createDocumentClient } from '../../adapters/dynamoClient.js';

export async function handler(): Promise<{ seeded: true }> {
  await seedMissingStock(createDocumentClient(), CONFIG.dynamoTable, CONFIG.initialStock);
  return { seeded: true };
}
