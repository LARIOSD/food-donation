import { postAssistant } from './handlers/assistant.js'
import type { HttpRequest, HttpResponse } from './http.js'
import { handleError } from './middleware/handle-error.js'
import { validateRequest } from './middleware/validate-request.js'
import { assistantRequestSchema } from './schemas/assistant.schema.js'
import { applyCors } from './server.js'

export async function handleAssistantHttp(req: HttpRequest, res: HttpResponse): Promise<void> {
  const origin = req.header('origin')
  const preflight = req.method === 'OPTIONS'
  applyCors(origin, res, preflight)
  if (preflight) {
    res.status(204).end()
    return
  }

  if (req.method !== 'POST' || !isAssistantPath(req.path)) {
    res.status(404).json({ error: 'No encontrado' })
    return
  }

  const failure = validateRequest(assistantRequestSchema, req)
  if (failure) {
    res.status(failure.statusCode).json(failure.body)
    return
  }

  try {
    await postAssistant(req, res)
  } catch (error: unknown) {
    handleError(error, res)
  }
}

function isAssistantPath(path: string): boolean {
  const normalized = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path
  return normalized === '/' || normalized === '/assistant'
}
