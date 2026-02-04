/**
 * Retry utility with exponential backoff
 */

export const isRetryableError = (error: any): boolean => {
  if (!error) return false;
  
  // Сетевые ошибки
  if (error.message?.includes('network') || error.message?.includes('fetch')) {
    return true;
  }
  
  // HTTP ошибки 5xx (серверные)
  if (error.status >= 500 && error.status < 600) {
    return true;
  }
  
  // Таймауты
  if (error.message?.includes('timeout')) {
    return true;
  }
  
  // Supabase специфичные ошибки
  if (error.code === 'PGRST301' || error.code === 'PGRST116') {
    return false; // Не повторяемые ошибки
  }
  
  // По умолчанию повторяем для сетевых ошибок
  if (error.message?.toLowerCase().includes('network') || 
      error.message?.toLowerCase().includes('connection')) {
    return true;
  }
  
  return false;
};

export const retryWithBackoff = async <T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  baseDelay: number = 1000
): Promise<T> => {
  let lastError: any;
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      if (!isRetryableError(error)) {
        // Не повторяемая ошибка - сразу выбрасываем
        throw error;
      }
      
      if (attempt === maxRetries - 1) {
        // Последняя попытка - выбрасываем ошибку
        throw error;
      }
      
      // Exponential backoff: 1s, 2s, 4s
      const delay = baseDelay * Math.pow(2, attempt);
      console.log(`⏳ Retry attempt ${attempt + 1}/${maxRetries} after ${delay}ms`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
};
