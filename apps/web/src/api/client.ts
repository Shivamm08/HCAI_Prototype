import { DEFAULT_PERSONA_ID, PERSONA_HEADER, type ApiError, type MemberId } from '@fairvoyage/shared';
import { getPersonaId, setPersonaId } from '../state/personaStore';

// Small fetch wrapper for the FairVoyage API (/api). Every request carries the
// demo persona in the x-member-id header. Failed requests throw ApiRequestError.

export const API_BASE = '/api';

/** A failed API call: HTTP status plus the server's `{error, code, details}`. Status 0 means the server could not be reached. */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

/** True for an ApiRequestError, optionally with this error code ("not_member", "poll_decided" …). */
export function isApiError(error: unknown, code?: string): error is ApiRequestError {
  return error instanceof ApiRequestError && (code === undefined || error.code === code);
}

/** Turns anything thrown into an ApiRequestError (keeps the message). */
export function toApiError(error: unknown): ApiRequestError {
  if (error instanceof ApiRequestError) return error;
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  return new ApiRequestError(0, message, 'client');
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  signal?: AbortSignal;
  /** Act as another member for this call (the demo toolbar uses it); default: the current persona. */
  persona?: MemberId;
}

export interface ApiErrorEvent {
  error: ApiRequestError;
  method: HttpMethod;
  path: string;
}

const errorListeners = new Set<(event: ApiErrorEvent) => void>();

/** Listen to every failed request (the shell uses it for "not a member" and "unknown member"). */
export function onApiError(listener: (event: ApiErrorEvent) => void): () => void {
  errorListeners.add(listener);
  return () => {
    errorListeners.delete(listener);
  };
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function errorFrom(response: Response): Promise<ApiRequestError> {
  let body: Partial<ApiError> | undefined;
  try {
    const text = await response.text();
    body = text ? (JSON.parse(text) as Partial<ApiError>) : undefined;
  } catch {
    body = undefined;
  }
  const message = typeof body?.error === 'string' && body.error ? body.error : `Request failed (${response.status} ${response.statusText}).`;
  return new ApiRequestError(response.status, message, body?.code, body?.details);
}

/** Sends a request and returns the raw Response (throws ApiRequestError when it is not ok). */
export async function apiFetch(method: HttpMethod, path: string, body?: unknown, options: RequestOptions = {}): Promise<Response> {
  const persona = options.persona ?? getPersonaId();
  const headers: Record<string, string> = { Accept: 'application/json', [PERSONA_HEADER]: persona };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (isAbort(error)) throw error;
    const failure = new ApiRequestError(0, "Can't reach the FairVoyage server. Check that it is running, then try again.", 'network');
    report({ error: failure, method, path });
    throw failure;
  }

  if (!response.ok) {
    const failure = await errorFrom(response);
    // A remembered persona that no longer exists (for example after a reset): fall back to Alex.
    if (failure.code === 'unknown_member' && persona !== DEFAULT_PERSONA_ID && options.persona === undefined) {
      setPersonaId(DEFAULT_PERSONA_ID);
    }
    report({ error: failure, method, path });
    throw failure;
  }
  return response;
}

function report(event: ApiErrorEvent): void {
  for (const listener of errorListeners) listener(event);
}

/** Sends a request and parses the JSON answer (undefined for empty answers). */
export async function apiRequest<T>(method: HttpMethod, path: string, body?: unknown, options?: RequestOptions): Promise<T> {
  const response = await apiFetch(method, path, body, options);
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  const type = response.headers.get('content-type') ?? '';
  return (type.includes('json') ? JSON.parse(text) : text) as T;
}

export const apiGet = <T>(path: string, options?: RequestOptions) => apiRequest<T>('GET', path, undefined, options);
export const apiPost = <T>(path: string, body?: unknown, options?: RequestOptions) => apiRequest<T>('POST', path, body ?? {}, options);
export const apiPatch = <T>(path: string, body: unknown, options?: RequestOptions) => apiRequest<T>('PATCH', path, body, options);
export const apiDelete = <T>(path: string, options?: RequestOptions) => apiRequest<T>('DELETE', path, undefined, options);

/** GET as plain text (the sample WhatsApp export). */
export async function apiGetText(path: string, options?: RequestOptions): Promise<string> {
  const response = await apiFetch('GET', path, undefined, options);
  return response.text();
}

/** GET a file with the persona header and hand it to the browser as a download (ICS, data export). */
export async function apiDownload(path: string, fallbackName: string, options?: RequestOptions): Promise<void> {
  const response = await apiFetch('GET', path, undefined, options);
  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') ?? '';
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  downloadBlob(blob, match?.[1] ? decodeURIComponent(match[1]) : fallbackName);
}

/** Saves a Blob as a file through a temporary link. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
