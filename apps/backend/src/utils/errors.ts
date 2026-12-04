export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Array<{ field?: string; message: string }>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: Array<{ field?: string; message: string }>
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export const Errors = {
  badRequest: (message: string, details?: Array<{ field?: string; message: string }>) =>
    new AppError(400, 'BAD_REQUEST', message, details),
  unauthorized: (message = 'Authentication required') =>
    new AppError(401, 'UNAUTHORIZED', message),
  forbidden: (message = 'You do not have permission to access this resource') =>
    new AppError(403, 'FORBIDDEN', message),
  notFound: (message = 'Resource not found') =>
    new AppError(404, 'NOT_FOUND', message),
  conflict: (message: string, code = 'CONFLICT') =>
    new AppError(409, code, message),
  unprocessable: (message: string, code = 'UNPROCESSABLE_ENTITY') =>
    new AppError(422, code, message),
  serviceUnavailable: (message = 'Dependent service unavailable') =>
    new AppError(503, 'SERVICE_UNAVAILABLE', message),
};
