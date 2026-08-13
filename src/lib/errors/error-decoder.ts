// ═══════════════════════════════════════════════════════════════
// Error Decoder — Hex code → explanation
// ═══════════════════════════════════════════════════════════════

import type { ApiError } from '../api/types';
import { ERROR_CODES, type ErrorInfo } from './error-codes';

export interface DecodedError {
  raw: ApiError;
  decoded: ErrorInfo | null;
  hexCode: string | null;
  httpStatus?: number;
  httpStatusText?: string;
}

/**
 * Parse a Dataverse API error response and decode the error code.
 * Always preserves the raw error — never hides it.
 */
export function decodeError(
  errorBody: unknown,
  httpStatus?: number,
  httpStatusText?: string
): DecodedError {
  const apiError = parseApiError(errorBody);
  const hexCode = extractHexCode(apiError);
  const decoded = hexCode ? ERROR_CODES[hexCode] ?? null : null;

  return {
    raw: apiError,
    decoded,
    hexCode,
    httpStatus,
    httpStatusText,
  };
}

/**
 * Parse various error response formats into a normalized ApiError.
 */
function parseApiError(body: unknown): ApiError {
  if (!body || typeof body !== 'object') {
    return {
      code: '',
      message: String(body ?? 'Unknown error'),
      raw: body,
    };
  }

  const obj = body as Record<string, unknown>;

  // Standard OData error envelope
  if (obj.error && typeof obj.error === 'object') {
    const err = obj.error as Record<string, unknown>;
    return {
      code: String(err.code ?? ''),
      message: String(err.message ?? ''),
      innererror: err.innererror as ApiError['innererror'],
      raw: body,
    };
  }

  // Direct error object
  if ('code' in obj && 'message' in obj) {
    return {
      code: String(obj.code ?? ''),
      message: String(obj.message ?? ''),
      innererror: obj.innererror as ApiError['innererror'],
      raw: body,
    };
  }

  // Power Pages error format
  if (obj.Message || obj.ExceptionMessage) {
    return {
      code: String(obj.ErrorCode ?? obj.error_code ?? ''),
      message: String(obj.Message ?? obj.ExceptionMessage ?? ''),
      raw: body,
    };
  }

  return {
    code: '',
    message: JSON.stringify(body),
    raw: body,
  };
}

/**
 * Extract the hex error code from an ApiError.
 * Checks code, innererror.code, and message string for 0x patterns.
 */
function extractHexCode(error: ApiError): string | null {
  // Direct hex code
  if (error.code && /^0x[0-9a-fA-F]+$/i.test(error.code)) {
    return error.code.toLowerCase();
  }

  // Inner error code
  if (error.innererror?.code && /^0x[0-9a-fA-F]+$/i.test(error.innererror.code)) {
    return error.innererror.code.toLowerCase();
  }

  // Search in message string
  const messageMatch = error.message.match(/0x[0-9a-fA-F]{8}/i);
  if (messageMatch) {
    return messageMatch[0].toLowerCase();
  }

  // Search in inner message
  if (error.innererror?.message) {
    const innerMatch = error.innererror.message.match(/0x[0-9a-fA-F]{8}/i);
    if (innerMatch) {
      return innerMatch[0].toLowerCase();
    }
  }

  return null;
}

/**
 * Get a human-readable HTTP status description.
 */
export function getHttpStatusDescription(status: number): string {
  const map: Record<number, string> = {
    200: 'OK',
    201: 'Created',
    204: 'No Content (Success)',
    304: 'Not Modified',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    405: 'Method Not Allowed',
    409: 'Conflict',
    412: 'Precondition Failed',
    413: 'Payload Too Large',
    429: 'Too Many Requests',
    500: 'Internal Server Error',
    501: 'Not Implemented',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
  };
  return map[status] ?? `HTTP ${status}`;
}

/**
 * Get the semantic color category for an HTTP status code.
 */
export function getHttpStatusColor(status: number): 'success' | 'warning' | 'error' | 'pending' {
  if (status >= 200 && status < 300) return 'success';
  if (status >= 300 && status < 400) return 'warning';
  if (status >= 400) return 'error';
  return 'pending';
}

/** User-facing hint when schema fetch fails from a Power Pages tab. */
export function explainSchemaLoadError(message: string | null | undefined): string {
  const text = (message ?? '').toLowerCase();
  if (text.includes('not a member of the organization')) {
    return 'Power Pages login is not a Dataverse session. Open the Dataverse URL in this same Chrome profile, sign in as a user who exists in that org (System Administrator / Customizer), wait until the model-driven app loads, then click Retry.';
  }
  if (text.includes('unauthorized') || text.includes('401') || text.includes('privilege')) {
    return 'No Dataverse cookie for this org. Sign in at the Dataverse URL in this browser, then retry.';
  }
  return message || 'Failed to load tables from Dataverse.';
}
