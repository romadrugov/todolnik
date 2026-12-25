import { describe, expect, it } from 'vitest';
import { getSyncErrorMessage, isAlreadySaved, isRetryableError } from './retry';

describe('isRetryableError', () => {
  it('treats 5xx as retryable', () => {
    expect(isRetryableError({ status: 503, message: 'Service unavailable' })).toBe(true);
  });

  it('treats 408, 429, 409 as retryable', () => {
    expect(isRetryableError({ status: 408, message: 'Timeout' })).toBe(true);
    expect(isRetryableError({ status: 429, message: 'Too many requests' })).toBe(true);
    expect(isRetryableError({ status: 409, message: 'Conflict' })).toBe(true);
  });

  it('treats other 4xx as non-retryable', () => {
    expect(isRetryableError({ status: 404, message: 'Not found' })).toBe(false);
    expect(isRetryableError({ status: 403, message: 'Forbidden' })).toBe(false);
  });

  it('treats permanent PostgREST codes as non-retryable', () => {
    expect(isRetryableError({ code: 'PGRST116', message: 'No rows' })).toBe(false);
    expect(isRetryableError({ code: '23505', message: 'Unique violation' })).toBe(false);
  });

  it('treats network-like messages as retryable', () => {
    expect(isRetryableError({ message: 'Failed to fetch' })).toBe(true);
    expect(isRetryableError({ message: 'Network connection lost' })).toBe(true);
  });
});

describe('getSyncErrorMessage', () => {
  it('extracts message from error objects', () => {
    expect(getSyncErrorMessage({ message: 'Insert failed' })).toBe('Insert failed');
  });

  it('stringifies unknown values', () => {
    expect(getSyncErrorMessage(42)).toBe('42');
  });
});

describe('isAlreadySaved', () => {
  it('is true only for the same row sent twice', () => {
    expect(isAlreadySaved({ code: '23505', message: 'duplicate key value violates unique constraint "tasks_pkey"' })).toBe(true);
    expect(isAlreadySaved({ code: '23505', message: 'duplicate key value violates unique constraint "lists_name_key"' })).toBe(false);
    expect(isAlreadySaved(null)).toBe(false);
  });
});
