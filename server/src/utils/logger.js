/**
 * Safe logging helper.
 * - Never logs request bodies, headers, tokens or environment values.
 * - Error objects log name and message; stack only outside production.
 * - Silent in test runs to keep test output clean.
 */

const LEVEL_ORDER = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40 });

function currentThreshold() {
  const fallback = process.env.NODE_ENV === 'production' ? 'info' : 'debug';
  const configured = String(process.env.LOG_LEVEL || fallback).toLowerCase();
  return LEVEL_ORDER[configured] ?? LEVEL_ORDER.info;
}

function shouldLog(level) {
  if (process.env.NODE_ENV === 'test') return false;
  return LEVEL_ORDER[level] >= currentThreshold();
}

function formatError(error) {
  if (error instanceof Error) {
    const info = { name: error.name, message: error.message };
    if (process.env.NODE_ENV !== 'production' && error.stack) info.stack = error.stack;
    return info;
  }
  return { message: 'Non-error value supplied' };
}

function write(level, message, error) {
  if (!shouldLog(level)) return;
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`;
  const output = level === 'error' || level === 'warn' ? console.error : console.log;
  if (error !== undefined) {
    output(line, JSON.stringify(formatError(error)));
  } else {
    output(line);
  }
}

export const logger = {
  debug: (message, error) => write('debug', message, error),
  info: (message, error) => write('info', message, error),
  warn: (message, error) => write('warn', message, error),
  error: (message, error) => write('error', message, error),
};

export default logger;
