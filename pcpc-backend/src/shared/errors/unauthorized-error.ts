import { AppError } from './app-error.js';
export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required') { super('UNAUTHORIZED', message, 401); }
}
