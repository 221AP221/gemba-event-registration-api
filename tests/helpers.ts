import { createApp } from '../src/app';

export const app = createApp();

export function futureDate(hoursFromNow = 24): string {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

export function pastDate(hoursAgo = 1): string {
  return new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString();
}

export function validEventPayload(overrides: Record<string, unknown> = {}) {
  return {
    title: 'Sample Event',
    description: 'A sample event for tests',
    location: 'Baku',
    startsAt: futureDate(),
    capacity: 10,
    ...overrides,
  };
}

export function validRegistrationPayload(overrides: Record<string, unknown> = {}) {
  return {
    participantName: 'Test Participant',
    participantEmail: `participant-${Math.random().toString(36).slice(2)}@example.com`,
    ...overrides,
  };
}
