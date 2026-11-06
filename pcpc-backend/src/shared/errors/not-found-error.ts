import { AppError } from './app-error.js';
export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') { super('NOT_FOUND', message, 404); }
}
