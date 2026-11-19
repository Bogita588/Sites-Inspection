import { AppError } from './app-error.js';
export class ValidationError extends AppError {
  constructor(message = 'Some details are missing or wrong. Check the form and try again.', details: unknown[] = []) { super('VALIDATION_ERROR', message, 400, details); }
}
