import { AppError } from './app-error.js';
export class ConflictError extends AppError {
  constructor(message = 'The request conflicts with the current resource state', details: unknown[] = []) { super('CONFLICT', message, 409, details); }
}
