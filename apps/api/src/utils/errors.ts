export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const Errors = {
  badRequest: (code: string, message: string, details?: unknown) =>
    new AppError(400, code, message, details),
  unauthorized: (code = 'UNAUTHORIZED', message = 'Authentication required') =>
    new AppError(401, code, message),
  sessionExpired: (message = 'Your guest session has expired or been cleared') =>
    new AppError(401, 'SESSION_EXPIRED', message),
  forbidden: (code = 'FORBIDDEN', message = 'Access denied') =>
    new AppError(403, code, message),
  notFound: (code = 'NOT_FOUND', message = 'Resource not found') =>
    new AppError(404, code, message),
  conflict: (code = 'CONFLICT', message = 'Resource conflict') =>
    new AppError(409, code, message),
  tooManyRequests: (code = 'RATE_LIMITED', message = 'Too many attempts. Please try again later.') =>
    new AppError(429, code, message),
  unprocessable: (code = 'UNPROCESSABLE', message = 'Operation not permitted') =>
    new AppError(422, code, message),
};
