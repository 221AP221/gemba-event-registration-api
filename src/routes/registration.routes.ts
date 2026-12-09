import { Router } from 'express';
import { registrationController } from '../controllers/registration.controller';
import { validate } from '../middleware/validate';
import { createRegistrationSchema, registrationIdParamSchema } from '../schemas/registration.schema';
import { eventIdParamSchema } from '../schemas/event.schema';

// mergeParams so :id from the parent event router is visible here.
export const registrationRouter = Router({ mergeParams: true });

registrationRouter.post(
  '/',
  validate(eventIdParamSchema, 'params'),
  validate(createRegistrationSchema, 'body'),
  registrationController.create,
);

registrationRouter.delete(
  '/:registrationId',
  validate(registrationIdParamSchema, 'params'),
  registrationController.cancel,
);
