/**
 * Base class for all errors the API deliberately raises. Anything that
 * reaches the global error handler without being an AppError is treated as
 * an unexpected bug and reported as a generic 500 (details hidden from the
 * client, logged in full server-side).
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string) {
    super(404, 'NOT_FOUND', `${resource} not found`);
  }
}

export class DuplicateRegistrationError extends AppError {
  constructor() {
    super(409, 'DUPLICATE_REGISTRATION', 'This email is already registered for this event');
  }
}

export class EventFullError extends AppError {
  constructor() {
    super(409, 'EVENT_FULL', 'This event has reached its registration capacity');
  }
}

export class EventInPastError extends AppError {
  constructor() {
    super(409, 'EVENT_IN_PAST', 'Cannot register for an event that has already started or ended');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You are not authorized to perform this action') {
    super(403, 'FORBIDDEN', message);
  }
}

export class EmailNotAllowedError extends AppError {
  constructor() {
    super(
      403,
      'EMAIL_NOT_ALLOWED',
      'This email is not a registered system user. Ask an administrator to add it (POST /api/v1/admin/users) before registering for events.',
    );
  }
}

export class DuplicateUserError extends AppError {
  constructor() {
    super(409, 'DUPLICATE_USER', 'This email (or an equivalent domain wildcard) is already registered as a user');
  }
}

export class CapacityBelowRegisteredError extends AppError {
  constructor(registeredCount: number) {
    super(
      409,
      'CAPACITY_BELOW_REGISTERED_COUNT',
      `Cannot set capacity below the number of people already registered (${registeredCount})`,
    );
  }
}
