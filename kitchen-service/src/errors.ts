export type ErrorContext = Record<string, string | number | boolean | null>

export class AppError extends Error {
  readonly code: string
  readonly context: ErrorContext

  constructor(message: string, code: string, context: ErrorContext = {}) {
    super(message)
    this.name = new.target.name
    this.code = code
    this.context = context
  }
}

export class ValidationError extends AppError {
  constructor(message: string, context: ErrorContext = {}) {
    super(message, 'VALIDATION', context)
  }
}

export class TimeoutError extends AppError {
  constructor(message: string, context: ErrorContext = {}) {
    super(message, 'TIMEOUT', context)
  }
}

export class IntegrationError extends AppError {
  constructor(message: string, context: ErrorContext = {}) {
    super(message, 'INTEGRATION', context)
  }
}

export class DomainError extends AppError {
  constructor(message: string, context: ErrorContext = {}) {
    super(message, 'DOMAIN', context)
  }
}

export class ConflictError extends AppError {
  constructor(message: string, context: ErrorContext = {}) {
    super(message, 'CONFLICT', context)
  }
}

export class ConfigError extends AppError {
  constructor(message: string, context: ErrorContext = {}) {
    super(message, 'CONFIG', context)
  }
}

export function logError(error: unknown, context: ErrorContext = {}): void {
  const app = error instanceof AppError ? error : undefined
  console.error(JSON.stringify({
    level: 'error',
    message: error instanceof Error ? error.message : String(error),
    code: app?.code ?? 'INTERNAL',
    context: { ...app?.context, ...context },
  }))
}
