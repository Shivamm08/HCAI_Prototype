import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, type ZodTypeAny, type z } from 'zod';

/** An error with an HTTP status. The error handler turns it into `{error, code}`. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string, code = 'bad_request', details?: unknown): HttpError =>
  new HttpError(400, message, code, details);
export const forbidden = (message: string, code = 'forbidden'): HttpError => new HttpError(403, message, code);
export const notFound = (message: string, code = 'not_found'): HttpError => new HttpError(404, message, code);
export const conflict = (message: string, code = 'conflict'): HttpError => new HttpError(409, message, code);

export function describeZodError(error: ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid request';
  const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
  return `${where}${issue.message}`;
}

/** Validates a request body (or params) and returns the parsed value; 400 otherwise. */
export function parseBody<S extends ZodTypeAny>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw badRequest(describeZodError(result.error), 'invalid_body', result.error.flatten());
  return result.data;
}

/**
 * Wraps a route handler: a returned value is sent as JSON, and thrown errors
 * (also from async handlers) reach the error handler. Express 4 does not do this itself.
 */
export function route(handler: (req: Request, res: Response) => unknown): RequestHandler {
  return (req, res, next) => {
    Promise.resolve()
      .then(() => handler(req, res))
      .then((result) => {
        if (result !== undefined && !res.headersSent) res.json(result);
      })
      .catch(next);
  };
}

/** Final error handler: `{error: string, code?: string}` with the right status. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: describeZodError(err), code: 'invalid_body', details: err.flatten() });
    return;
  }
  const type = (err as { type?: unknown } | null)?.type;
  if (type === 'entity.too.large') {
    res.status(413).json({ error: 'That is too large to send.', code: 'too_large' });
    return;
  }
  if (type === 'entity.parse.failed') {
    res.status(400).json({ error: 'The request body is not valid JSON.', code: 'bad_json' });
    return;
  }
  console.error('[server] Unexpected error:', err);
  res.status(500).json({ error: 'Something went wrong on the server.', code: 'internal' });
}
