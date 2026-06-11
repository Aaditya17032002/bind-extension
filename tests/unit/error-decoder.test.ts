import { describe, it, expect } from 'vitest';
import { decodeError, getHttpStatusDescription, getHttpStatusColor } from '../../src/lib/errors/error-decoder';
import errorResponses from '../fixtures/error-responses.json';

describe('Error Decoder', () => {
  it('should decode a standard Dataverse error with hex code', () => {
    const result = decodeError(errorResponses.objectDoesNotExist, 404, 'Not Found');
    expect(result.success).toBeUndefined(); // DecodedError does not contain success
    expect(result.hexCode).toBe('0x80040217');
    expect(result.decoded).not.toBeNull();
    expect(result.decoded?.name).toBe('ObjectDoesNotExist');
    expect(result.httpStatus).toBe(404);
  });

  it('should decode a table permission error', () => {
    const result = decodeError(errorResponses.missingTablePermission, 403, 'Forbidden');
    expect(result.hexCode).toBe('0x80048d19');
    expect(result.decoded?.name).toBe('TablePermissionDenied');
  });

  it('should decode a Power Pages error format', () => {
    const result = decodeError(errorResponses.powerPagesError, 403);
    // ErrorCode: -2147016655 translates to 0x80048d11 in unsigned hex or we can verify how code is handled
    expect(result.raw.message).toBe('Table permission check failed for entity contact');
  });

  it('should handle raw string errors safely', () => {
    const result = decodeError(errorResponses.rawStringError, 500);
    expect(result.raw.message).toBe('An unexpected error occurred.');
    expect(result.hexCode).toBeNull();
    expect(result.decoded).toBeNull();
  });

  it('should return correct HTTP status descriptions', () => {
    expect(getHttpStatusDescription(200)).toBe('OK');
    expect(getHttpStatusDescription(404)).toBe('Not Found');
    expect(getHttpStatusDescription(999)).toBe('HTTP 999');
  });

  it('should return correct HTTP status semantic colors', () => {
    expect(getHttpStatusColor(204)).toBe('success');
    expect(getHttpStatusColor(304)).toBe('warning');
    expect(getHttpStatusColor(400)).toBe('error');
  });
});
