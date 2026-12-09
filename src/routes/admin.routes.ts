import { Router } from 'express';
import { isValidAdminKey } from '../services/registration.service';
import { headerValue } from '../utils/headers';
import { ForbiddenError } from '../errors/AppError';
import { validate, getValidated } from '../middleware/validate';
import { createUserSchema, CreateUserInput } from '../schemas/user.schema';
import { toUserDto, userService } from '../services/user.service';

export const adminRouter = Router();

/**
 * Every /admin/users route requires a valid X-Admin-Key — this is the
 * mechanism that provisions the event-registration allowlist (see
 * UserService / migration 20260101000004), so it's organizer-only by
 * design, same trust level as cancelling someone else's registration.
 */
function requireAdmin(req: import('express').Request, _res: import('express').Response, next: import('express').NextFunction) {
  if (!isValidAdminKey(headerValue(req.headers['x-admin-key']))) {
    throw new ForbiddenError('Invalid or missing X-Admin-Key');
  }
  next();
}

/**
 * Lets the test panel's login screen verify an admin key BEFORE treating
 * the visitor as logged in (rather than silently accepting any typed key
 * and only failing later, confusingly, on the first cancel attempt).
 * Stateless — there's no session to create, this just answers "is this key
 * currently valid," the same check `RegistrationService.cancel` and
 * `maskEmailsUnlessAuthorized` already perform on every request. Not one
 * of the assignment's three required endpoints; purely supporting
 * infrastructure for the bundled demo panel's login screen.
 */
adminRouter.get('/session', (req, res) => {
  const key = headerValue(req.headers['x-admin-key']);
  if (!isValidAdminKey(key)) {
    throw new ForbiddenError('Invalid or missing X-Admin-Key');
  }
  res.status(200).json({ role: 'admin' });
});

/**
 * Add an email (or a "*@domain.tld" wildcard) to the event-registration
 * allowlist. NOT one of the assignment's three required endpoints —
 * this is how an organizer provisions who is even allowed to register
 * for events (see "EmailNotAllowedError" / RegistrationService.register).
 */
adminRouter.post('/users', requireAdmin, validate(createUserSchema, 'body'), async (_req, res) => {
  const input = getValidated<CreateUserInput>(res, 'body');
  const user = await userService.create(input);
  res.status(201).json(toUserDto(user));
});

/** Lists the allowlist — lets the panel show/manage it. Admin-only. */
adminRouter.get('/users', requireAdmin, async (_req, res) => {
  const users = await userService.list();
  res.status(200).json({ items: users.map(toUserDto) });
});
