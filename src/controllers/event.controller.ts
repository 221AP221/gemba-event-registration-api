import { Request, Response } from 'express';
import { eventService } from '../services/event.service';
import { toEventDto, toRegistrationDto } from '../db/types';
import { getValidated } from '../middleware/validate';
import {
  CreateEventInput,
  ListEventsQuery,
  ListRegistrationsQuery,
  UpdateEventInput,
} from '../schemas/event.schema';
import { emailsMatch, isValidAdminKey } from '../services/registration.service';
import { headerValue } from '../utils/headers';

const HIDDEN_EMAIL_PLACEHOLDER = '🔒 gizli (yalnız admin görə bilər)';

/**
 * Names stay visible to everyone (only the brief's own "who's registered"
 * requirement), but emails are personal contact info other attendees have
 * no reason to see. Full email is shown only to: an organizer (valid
 * X-Admin-Key), or the registrant themself, identified by sending their own
 * email back as X-My-Email (this is the same lightweight "prove you know
 * the email you registered with" model used for self-service cancel —
 * see RegistrationService.cancel / README "Ownership model for
 * cancellation"). Every other row is redacted to a fixed placeholder so the
 * response shape never changes and no partial-email fingerprinting is
 * possible either.
 */
function maskEmailsUnlessAuthorized<T extends { participantEmail: string; email: string }>(
  items: T[],
  { isAdmin, myEmail }: { isAdmin: boolean; myEmail: string | undefined },
): T[] {
  if (isAdmin) return items;
  return items.map((item) => {
    if (emailsMatch(myEmail, item.participantEmail)) return item;
    return { ...item, participantEmail: HIDDEN_EMAIL_PLACEHOLDER, email: HIDDEN_EMAIL_PLACEHOLDER };
  });
}

export const eventController = {
  async create(_req: Request, res: Response): Promise<void> {
    const input = getValidated<CreateEventInput>(res, 'body');
    const event = await eventService.create(input);
    res.status(201).json(toEventDto(event));
  },

  async list(_req: Request, res: Response): Promise<void> {
    const query = getValidated<ListEventsQuery>(res, 'query');
    const { items, total, page, pageSize } = await eventService.list(query);
    res.status(200).json({
      items: items.map(toEventDto),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  },

  async getById(_req: Request, res: Response): Promise<void> {
    const { id } = getValidated<{ id: string }>(res, 'params');
    const event = await eventService.getById(id);
    res.status(200).json(toEventDto(event));
  },

  async update(_req: Request, res: Response): Promise<void> {
    const { id } = getValidated<{ id: string }>(res, 'params');
    const input = getValidated<UpdateEventInput>(res, 'body');
    const event = await eventService.update(id, input);
    res.status(200).json(toEventDto(event));
  },

  async delete(_req: Request, res: Response): Promise<void> {
    const { id } = getValidated<{ id: string }>(res, 'params');
    await eventService.delete(id);
    res.status(204).send();
  },

  async listRegistrations(req: Request, res: Response): Promise<void> {
    const { id } = getValidated<{ id: string }>(res, 'params');
    const query = getValidated<ListRegistrationsQuery>(res, 'query');
    const { items, total, page, pageSize } = await eventService.listRegistrations(id, query);
    const isAdmin = isValidAdminKey(headerValue(req.headers['x-admin-key']));
    const myEmail = headerValue(req.headers['x-my-email']);
    res.status(200).json({
      items: maskEmailsUnlessAuthorized(items.map(toRegistrationDto), { isAdmin, myEmail }),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  },
};
