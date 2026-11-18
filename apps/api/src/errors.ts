import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

/** Thrown for a bad request body. The list routes turn it into a 400 response. */
export class InvalidInput extends Error {}

export type ErrorCode = 'invalid_input' | 'access_denied' | 'not_found' | 'storage_error';

/** Sends the shared error shape: `{ error: { code, message } }`. */
export function errorResponse(
  context: Context,
  status: ContentfulStatusCode,
  code: ErrorCode,
  message: string,
) {
  return context.json({ error: { code, message } }, status);
}
