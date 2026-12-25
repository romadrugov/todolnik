/**
 * Retry utility with exponential backoff and sync-error classification.
 */

type SyncErrorLike = {
  message?: string;
  status?: number;
  code?: string;
};

export const getSyncErrorMessage = (error: unknown): string => {
  if (!error) return 'Unknown error';
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && 'message' in error) {
    const message = (error as SyncErrorLike).message;
    if (typeof message === 'string' && message.length > 0) return message;
  }
  return String(error);
};

export const isRetryableError = (error: unknown): boolean => {
  if (!error) return false;

  if (typeof error === 'object') {
    const e = error as SyncErrorLike;

    if (e.code === 'PGRST301' || e.code === 'PGRST116' || e.code === '42501' || e.code === '23505') {
      return false;
    }

    if (typeof e.status === 'number') {
      if (e.status >= 500 && e.status < 600) return true;
      if (e.status === 408 || e.status === 429 || e.status === 409) return true;
      if (e.status >= 400 && e.status < 500) return false;
    }
  }

  const message = getSyncErrorMessage(error).toLowerCase();
  if (
    message.includes('network') ||
    message.includes('fetch') ||
    message.includes('timeout') ||
    message.includes('connection')
  ) {
    return true;
  }

  return false;
};

/** The row is already there: an earlier try got through and only its answer was lost. */
export const isAlreadySaved = (error: unknown): boolean =>
  !!error && typeof error === 'object' && (error as SyncErrorLike).code === '23505' && getSyncErrorMessage(error).includes('_pkey');

export const retryWithBackoff = async <T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  baseDelay: number = 1000
): Promise<T> => {
  let lastError: unknown;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      if (!isRetryableError(error)) {
        throw error;
      }

      if (attempt === maxRetries - 1) {
        throw error;
      }

      const delay = baseDelay * Math.pow(2, attempt);
      console.log(`⏳ Retry attempt ${attempt + 1}/${maxRetries} after ${delay}ms`);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
};
