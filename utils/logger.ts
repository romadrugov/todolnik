/**
 * Structured logging utility with Supabase error reporting
 */

import { supabase } from '../supabaseClient';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  level: LogLevel;
  message: string;
  data?: any;
  timestamp: string;
  location?: string;
}

const MAX_LOG_ENTRIES = 100;
const LOG_STORAGE_KEY = 'todolnik_logs';
const ERROR_REPORT_DEBOUNCE_MS = 5000; // Не отправляем одинаковые ошибки чаще раз в 5 секунд

const isDev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV ?? false;

// Кэш для предотвращения дублирования ошибок
const errorReportCache = new Map<string, number>();

const getLogLevel = (): LogLevel => {
  if (isDev) return 'debug';
  return 'info';
};

const shouldLog = (level: LogLevel): boolean => {
  const currentLevel = getLogLevel();
  const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
  return levels.indexOf(level) >= levels.indexOf(currentLevel);
};

const formatLogEntry = (level: LogLevel, message: string, data?: any, location?: string): LogEntry => {
  return {
    level,
    message,
    data,
    timestamp: new Date().toISOString(),
    location
  };
};

const saveToStorage = (entry: LogEntry) => {
  try {
    const logs = JSON.parse(localStorage.getItem(LOG_STORAGE_KEY) || '[]') as LogEntry[];
    logs.push(entry);
    
    // Ограничить количество логов
    if (logs.length > MAX_LOG_ENTRIES) {
      logs.shift();
    }
    
    localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(logs));
  } catch (error) {
    // Игнорировать ошибки сохранения логов
  }
};

// Функция для безопасной сериализации ошибок (избегает circular structure)
const serializeError = (error: any): any => {
  if (!error) return null;
  
  // Если это обычный объект, попробуем сериализовать напрямую
  if (typeof error !== 'object') {
    return { value: error };
  }
  
  // Для ошибок Dexie и других специальных объектов извлекаем только нужные поля
  if (error.name === 'DexieError2' || error.name === 'VersionError' || error.name === 'DatabaseClosedError') {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
      // Извлекаем только простые поля из внутренней ошибки
      inner: error.inner ? {
        name: error.inner.name,
        message: error.inner.message
      } : null
    };
  }
  
  // Для обычных Error объектов
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack
    };
  }
  
  // Для обычных объектов пытаемся сериализовать, но с защитой от circular references
  try {
    // Используем JSON.stringify с replacer для удаления циклических ссылок
    const seen = new WeakSet();
    return JSON.parse(JSON.stringify(error, (_key, value) => {
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) {
          return '[Circular]';
        }
        seen.add(value);
      }
      // Удаляем функции и промисы
      if (typeof value === 'function' || (value && typeof value.then === 'function')) {
        return undefined;
      }
      return value;
    }));
  } catch (e) {
    // Если не удалось сериализовать, возвращаем только строковое представление
    return {
      stringified: String(error),
      errorType: error.constructor?.name || 'Unknown'
    };
  }
};

// Отправка критичных ошибок в Supabase
const reportErrorToSupabase = async (
  level: 'error' | 'warn',
  message: string,
  data?: any,
  location?: string
) => {
  try {
    // Проверяем, не отправляли ли мы эту ошибку недавно
    const errorKey = `${level}:${message}:${location || ''}`;
    const lastReported = errorReportCache.get(errorKey) || 0;
    const now = Date.now();
    
    if (now - lastReported < ERROR_REPORT_DEBOUNCE_MS) {
      return; // Пропускаем, если ошибка уже была отправлена недавно
    }
    
    errorReportCache.set(errorKey, now);
    
    // Очищаем старые записи из кэша (старше 1 минуты)
    for (const [key, timestamp] of errorReportCache.entries()) {
      if (now - timestamp > 60000) {
        errorReportCache.delete(key);
      }
    }
    
    // Получаем текущего пользователя
    const { data: { user } } = await supabase.auth.getUser();
    
    // Получаем информацию о браузере и URL
    const userAgent = navigator.userAgent;
    const url = window.location.href;
    
    // Безопасно сериализуем данные ошибки
    const serializedData = serializeError(data);
    
    // Подготавливаем данные для отправки
    const errorData: any = {
      level,
      message,
      location,
      user_agent: userAgent,
      url,
      error_data: serializedData,
    };
    
    if (user) {
      errorData.user_id = user.id;
    }
    
    // Отправляем в Supabase (не ждём результата, чтобы не блокировать UI)
    // @ts-ignore - Supabase типизация ограничена для insert операций
    (supabase.from('error_logs').insert([errorData]) as Promise<{ error: unknown }>).then(({ error }) => {
      if (error && isDev) {
        console.warn('Failed to report error to Supabase:', error);
      }
    }).catch((err) => {
      if (isDev) {
        console.warn('Error reporting failed:', err);
      }
    });
  } catch (err) {
    // Молча игнорируем ошибки отправки (чтобы не создавать бесконечный цикл)
    if (isDev) {
      console.warn('Error in reportErrorToSupabase:', err);
    }
  }
};

export const logger = {
  debug: (message: string, data?: any, location?: string) => {
    if (!shouldLog('debug')) return;
    const entry = formatLogEntry('debug', message, data, location);
    console.debug(`[DEBUG] ${message}`, data || '');
    if (isDev) saveToStorage(entry);
  },
  
  info: (message: string, data?: any, location?: string) => {
    if (!shouldLog('info')) return;
    const entry = formatLogEntry('info', message, data, location);
    console.log(`[INFO] ${message}`, data || '');
    saveToStorage(entry);
  },
  
  warn: (message: string, data?: any, location?: string) => {
    if (!shouldLog('warn')) return;
    const entry = formatLogEntry('warn', message, data, location);
    console.warn(`[WARN] ${message}`, data || '');
    saveToStorage(entry);
    // Отправляем предупреждения в Supabase
    reportErrorToSupabase('warn', message, data, location);
  },
  
  error: (message: string, data?: any, location?: string) => {
    if (!shouldLog('error')) return;
    const entry = formatLogEntry('error', message, data, location);
    console.error(`[ERROR] ${message}`, data || '');
    saveToStorage(entry);
    // Отправляем ошибки в Supabase
    reportErrorToSupabase('error', message, data, location);
  },
  
  getLogs: (): LogEntry[] => {
    try {
      return JSON.parse(localStorage.getItem(LOG_STORAGE_KEY) || '[]') as LogEntry[];
    } catch {
      return [];
    }
  },
  
  clearLogs: () => {
    localStorage.removeItem(LOG_STORAGE_KEY);
  }
};
