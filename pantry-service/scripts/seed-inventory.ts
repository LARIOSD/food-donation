import 'reflect-metadata';
import { ensurePantrySeed } from '../src/adapters/ensurePantry.js';
import { logError } from '../src/errors.js';

ensurePantrySeed()
  .then(() => {
    console.log('Seed OK');
  })
  .catch((error: unknown) => {
    logError(error);
    process.exit(1);
  });
