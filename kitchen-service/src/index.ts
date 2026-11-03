import 'reflect-metadata'
import { startHttpServer } from './presentation/api/node-server.js'
import { CONFIG } from './config.js'

startHttpServer(CONFIG.port)
