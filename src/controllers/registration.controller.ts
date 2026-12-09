import { Request, Response } from 'express';
import { isValidAdminKey, registrationService } from '../services/registration.service';
import { toRegistrationCreatedDto } from '../db/types';
import { getValidated } from '../middleware/validate';
import { CreateRegistrationInput } from '../schemas/registration.schema';
import { headerValue } from '../utils/headers';

export const registrationController = {
  async create(_req: Request, res: Response): Promise<void> {
    const { id: eventId } = getValidated<{ id: string }>(res, 'params');
    const input = getValidated<CreateRegistrationInput>(res, 'body');
    const registration = await registrationService.register(eventId, input);
    // cancellationToken is returned ONLY here, once — the caller must save
    // it to cancel this registration themselves later (see README
    // "Ownership model for cancellation").
    res.status(201).json(toRegistrationCreatedDto(registration));
  },

  async cancel(req: Request, res: Response): Promise<void> {
    const { id: eventId, registrationId } = getValidated<{ id: string; registrationId: string }>(res, 'params');
    const cancellationToken = headerValue(req.headers['x-cancellation-token']);
    const participantEmail = headerValue(req.headers['x-participant-email']);
    const isAdmin = isValidAdminKey(headerValue(req.headers['x-admin-key']));
    await registrationService.cancel(eventId, registrationId, { cancellationToken, participantEmail, isAdmin });
    res.status(204).send();
  },
};
