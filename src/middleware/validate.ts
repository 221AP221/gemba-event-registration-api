import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodType } from 'zod';
import { ValidationError } from '../errors/AppError';

type Source = 'body' | 'params' | 'query';

// Express 5 exposes req.query/req.params as getters backed by internal
// state, so middleware can't reliably reassign them in place. We instead
// stash the parsed (type-coerced/trimmed) value on res.locals.validated,
// and controllers read from there via the helpers below.
export interface Validated {
  body?: unknown;
  params?: unknown;
  query?: unknown;
}

/**
 * Validates req[source] against a Zod schema and stores the parsed result
 * on res.locals.validated[source]. On failure, forwards a ValidationError
 * with field-level details to the central error handler.
 */
export function validate(schema: ZodType, source: Source = 'body') {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = schema.parse(req[source]);
      const validated = (res.locals.validated ?? {}) as Validated;
      validated[source] = parsed;
      res.locals.validated = validated;
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const details = err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        }));
        next(new ValidationError('Request validation failed', details));
        return;
      }
      next(err);
    }
  };
}

export function getValidated<T>(res: Response, source: Source): T {
  const validated = res.locals.validated as Validated | undefined;
  return validated?.[source] as T;
}
