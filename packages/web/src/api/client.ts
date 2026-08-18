import type { Locale } from '@cep/shared';

/**
 * Client HTTP.
 *
 * Chaque appel transporte la langue courante (`Accept-Language`) : l'API renvoie
 * les libellés métier déjà résolus, ce qui évite de dupliquer les traductions
 * côté client.
 */

export interface ApiErrorPayload {
  code: string;
  message: string;
  context: string;
  locale: Locale;
  details?: Record<string, unknown>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly payload: ApiErrorPayload;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  token?: string | null;
  locale: Locale;
  signal?: AbortSignal;
}

const BASE_URL = '/api/v1';

export async function apiRequest<T>(path: string, options: RequestOptions): Promise<T> {
  const headers: Record<string, string> = {
    'accept-language': options.locale,
    'x-locale': options.locale,
  };
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.token) headers['authorization'] = `Bearer ${options.token}`;

  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });

  const text = await response.text();
  const payload = text.length > 0 ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new ApiError(response.status, payload as ApiErrorPayload);
  }
  return payload as T;
}
