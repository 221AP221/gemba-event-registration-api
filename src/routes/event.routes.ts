import { Router } from 'express';
import { eventController } from '../controllers/event.controller';
import { validate } from '../middleware/validate';
import {
  createEventSchema,
  eventIdParamSchema,
  listEventsQuerySchema,
  listRegistrationsQuerySchema,
  updateEventSchema,
} from '../schemas/event.schema';
import { registrationRouter } from './registration.routes';

export const eventRouter = Router();

eventRouter.post('/', validate(createEventSchema, 'body'), eventController.create);
eventRouter.get('/', validate(listEventsQuerySchema, 'query'), eventController.list);
eventRouter.get('/:id', validate(eventIdParamSchema, 'params'), eventController.getById);
eventRouter.patch(
  '/:id',
  validate(eventIdParamSchema, 'params'),
  validate(updateEventSchema, 'body'),
  eventController.update,
);
eventRouter.delete('/:id', validate(eventIdParamSchema, 'params'), eventController.delete);
eventRouter.get(
  '/:id/registrations',
  validate(eventIdParamSchema, 'params'),
  validate(listRegistrationsQuerySchema, 'query'),
  eventController.listRegistrations,
);

// Mounts POST/DELETE /:id/registrations[/:registrationId]
eventRouter.use('/:id/registrations', registrationRouter);
