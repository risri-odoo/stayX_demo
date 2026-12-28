const isQuiet = process.env.NODE_ENV === 'test';

function format(level: string, message: string, meta?: Record<string, unknown>) {
  return JSON.stringify({
    ts: new Date().toISOString(),
    level,
    message,
    ...(meta ? meta : {}),
  });
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => {
    if (!isQuiet) console.log(format('INFO', message, meta));
  },
  warn: (message: string, meta?: Record<string, unknown>) => {
    if (!isQuiet) console.warn(format('WARN', message, meta));
  },
  error: (message: string, meta?: Record<string, unknown>) => {
    console.error(format('ERROR', message, meta));
  },
};
