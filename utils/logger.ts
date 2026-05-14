/**
 * Structured logging utility with Supabase error reporting
 */

import { supabase } from '../supabaseClient';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Injected by Vite / Vitest define */
declare const __TODOLNIK_APP_VERSION__: string;

interface LogEntry {
  level: LogLevel;
  message: string;
  data?: any;
  timestamp: string;
  location?: string;
}

/** Optional metadata for remote error/warn reports (Supabase). */
export type LoggerReportMeta = {
  /** Stable key for analytics and deduplication (e.g. load_user_data_parallel_timeout). */
  fingerprint?: string;
  /** Small JSON-safe payload: phase, timings, channel name, etc. */
  context?: Record<string, unknown>;
};

const MAX_LOG_ENTRIES = 100;
const LOG_STORAGE_KEY = 'todolnik_logs';
const ERROR_REPORT_DEBOUNCE_MS = 5000; // Не отправляем одинаковые ошибки чаще раз в 5 секунд

const isDev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV ?? false;

const appVersionFromBuild =
  typeof __TODOLNIK_APP_VERSION__ === 'string' && __TODOLNIK_APP_VERSION__.length > 0
    ? __TODOLNIK_APP_VERSION__
    : undefined;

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

/** Normalize dynamic parts of messages so debouncing groups similar events. */
const normalizeMessageForDedupe = (message: string): string =>
  message
    .replace(/\b\d+ms\b/g, 'NMS')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, 'UUID');

const buildReportDedupeKey = (
  level: 'error' | 'warn',
  message: string,
  location: string | undefined,
  fingerprint?: string
): string => {
  const core = fingerprint || normalizeMessageForDedupe(message);
  return `${level}:${core}:${location || ''}`;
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
  location?: string,
  meta?: LoggerReportMeta
) => {
  try {
    const dedupeKey = buildReportDedupeKey(level, message, location, meta?.fingerprint);
    const lastReported = errorReportCache.get(dedupeKey) || 0;
    const now = Date.now();
    
    if (now - lastReported < ERROR_REPORT_DEBOUNCE_MS) {
      return; // Пропускаем, если ошибка уже была отправлена недавно
    }
    
    errorReportCache.set(dedupeKey, now);
    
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
    
    const errorData: Record<string, unknown> = {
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

    if (meta?.fingerprint) {
      errorData.fingerprint = meta.fingerprint;
    }
    if (appVersionFromBuild) {
      errorData.app_version = appVersionFromBuild;
    }
    if (meta?.context != null && Object.keys(meta.context).length > 0) {
      errorData.context = meta.context;
    }
    
    // Отправляем в Supabase (не ждём результата, чтобы не блокировать UI)
    (supabase.from('error_logs').insert([errorData] as any) as Promise<{ error: unknown }>).then(({ error }) => {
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
  
  warn: (message: string, data?: any, location?: string, meta?: LoggerReportMeta) => {
    if (!shouldLog('warn')) return;
    const entry = formatLogEntry('warn', message, data, location);
    console.warn(`[WARN] ${message}`, data || '');
    saveToStorage(entry);
    reportErrorToSupabase('warn', message, data, location, meta);
  },
  
  error: (message: string, data?: any, location?: string, meta?: LoggerReportMeta) => {
    if (!shouldLog('error')) return;
    const entry = formatLogEntry('error', message, data, location);
    console.error(`[ERROR] ${message}`, data || '');
    saveToStorage(entry);
    reportErrorToSupabase('error', message, data, location, meta);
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
