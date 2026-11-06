import { AppError } from './app-error.js';
export class ValidationError extends AppError {
  constructor(message = 'Request validation failed', details: unknown[] = []) { super('VALIDATION_ERROR', message, 400, details); }
}
