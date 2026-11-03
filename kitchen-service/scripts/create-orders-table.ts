import { ensureOrdersTable } from '../src/adapters/ensureOrdersTable.js'
import { logError } from '../src/errors.js'

ensureOrdersTable()
  .then(() => {
    console.log('Orders table OK')
  })
  .catch((error: unknown) => {
    logError(error)
    process.exit(1)
  })
