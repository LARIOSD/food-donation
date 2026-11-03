import { createBufferedResponse, createHttpRequest, normalizeHeaders, parseJsonBody, queryFromSearch, readHeader } from './http.js';
import { handleHttp, respondInvalidJson } from './server.js';

export type ApiGatewayHttpV2Event = {
  version?: string;
  rawPath?: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: {
    http?: {
      method?: string;
      path?: string;
    };
  };
};

export type ApiGatewayHttpV2Result = {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
};

export async function handler(event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Result> {
  const headers = normalizeHeaders(event.headers ?? {});
  const origin = readHeader(headers, 'origin');
  const res = createBufferedResponse();
  const raw = decodeBody(event);
  const parsed = parseJsonBody(raw);
  if (!parsed.ok) {
    respondInvalidJson(origin, res);
    return toResult(res);
  }

  const closes: Array<() => void> = [];
  const path = event.requestContext?.http?.path ?? event.rawPath ?? '/';
  const req = createHttpRequest({
    method: (event.requestContext?.http?.method ?? 'GET').toUpperCase(),
    path,
    query: queryFromSearch(new URLSearchParams(event.rawQueryString ?? '')),
    body: parsed.value,
    headers,
    onClose(listener: () => void): void {
      closes.push(listener);
    },
  });
  await handleHttp(req, res);
  if (!res.ended) {
    for (const listener of closes) listener();
    res.end();
  }
  return toResult(res);
}

function decodeBody(event: ApiGatewayHttpV2Event): string {
  if (!event.body) return '';
  if (event.isBase64Encoded) return Buffer.from(event.body, 'base64').toString('utf8');
  return event.body;
}

function toResult(res: ReturnType<typeof createBufferedResponse>): ApiGatewayHttpV2Result {
  const snapshot = res.snapshot();
  return {
    statusCode: snapshot.statusCode,
    headers: snapshot.headers,
    body: snapshot.body,
  };
}
