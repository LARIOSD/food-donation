import 'reflect-metadata';
import { startHttpServer } from './presentation/api/node-server.js';
import { CONFIG } from './config.js';

if (process.env.NODE_ENV !== 'test') {
  startHttpServer(CONFIG.port);
}
