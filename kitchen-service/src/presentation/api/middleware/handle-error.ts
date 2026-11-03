import type { HttpResponse } from '../http.js'
import {
  AppError,
  ConfigError,
  ConflictError,
  DomainError,
  IntegrationError,
  TimeoutError,
  ValidationError,
  logError,
} from '../../../errors.js'

export function handleError(error: unknown, res: HttpResponse): void {
  logError(error)
  if (res.headersSent) {
    res.end()
    return
  }

  if (error instanceof ValidationError) {
    res.status(400).json({ error: error.message })
    return
  }
  if (error instanceof ConflictError) {
    res.status(409).json({ error: error.message })
    return
  }
  if (error instanceof DomainError) {
    res.status(422).json({ error: error.message })
    return
  }
  if (error instanceof IntegrationError) {
    res.status(502).json({ error: error.message })
    return
  }
  if (error instanceof TimeoutError) {
    res.status(504).json({ error: error.message })
    return
  }
  if (error instanceof ConfigError) {
    res.status(500).json({ error: 'Error de configuración' })
    return
  }
  if (error instanceof AppError) {
    res.status(500).json({ error: error.message })
    return
  }
  res.status(500).json({ error: 'Error interno' })
}
