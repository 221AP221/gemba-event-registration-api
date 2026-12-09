import { Router } from 'express';
import { env } from '../config/env';
import { registrationService } from '../services/registration.service';
import { userService } from '../services/user.service';
import { headerValue } from '../utils/headers';
import { ForbiddenError } from '../errors/AppError';

export const usersRouter = Router();

/**
 * Lets the test panel's login screen verify, BEFORE treating a visitor as
 * logged in, that the email they typed is a real, known participant —
 * mirroring how /admin/session verifies the admin key up front rather
 * than silently accepting anything and only failing later on the first
 * action. Accepts either: an email already on the allowlist (see
 * UserService — now the normal case, since that's also required to
 * register at all), or one with at least one existing registration
 * (kept for back-compat: an email a prior wildcard-domain registration
 * created before this account was ever explicitly added). This is a
 * login-screen UX gate only, not an authorization check: ownership of any
 * single registration is still enforced per-request by
 * RegistrationService.cancel/maskEmailsUnlessAuthorized, exactly as
 * before. Not one of the assignment's three required endpoints; purely
 * supporting infrastructure for the bundled demo panel.
 */
usersRouter.get('/session', async (req, res) => {
  const email = headerValue(req.headers['x-participant-email'])?.trim();
  // Without the allowlist (default) the panel login accepts any well-formed
  // e-mail — the e-mail itself is the identity. With ENFORCE_EMAIL_ALLOWLIST it
  // must be allowlisted or already registered.
  const known =
    !!email &&
    (!env.enforceEmailAllowlist
      ? email.includes('@')
      : (await userService.isEmailAllowed(email)) || (await registrationService.emailHasAnyRegistration(email)));
  if (!known) {
    throw new ForbiddenError(
      'This email is not a known participant. Register for an event first, or double-check the address.',
    );
  }
  res.status(200).json({ role: 'user', email });
});

/**
 * Cross-event "my registrations" list for the test panel's logged-in
 * İstifadəçi view — every event this email has registered for, newest
 * first. Not one of the assignment's three required endpoints; supporting
 * infrastructure for the bundled demo panel, same as /session above. No
 * separate authorization beyond "knows the email": this mirrors the same
 * lightweight ownership model used for cancellation (see README) rather
 * than introducing a new one here.
 */
usersRouter.get('/registrations', async (req, res) => {
  const email = headerValue(req.headers['x-participant-email'])?.trim();
  if (!email) {
    throw new ForbiddenError('Missing X-Participant-Email header.');
  }
  const items = await registrationService.listByEmail(email);
  res.status(200).json({ items });
});
