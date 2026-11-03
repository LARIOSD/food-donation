import type { HttpRequest, HttpResponse } from '../http.js';

export function getHealth(_req: HttpRequest, res: HttpResponse): void {
  res.json({ status: 'ok' });
}
