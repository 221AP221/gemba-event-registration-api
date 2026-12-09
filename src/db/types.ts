// Raw DB row shapes (snake_case, as stored in Postgres).
export interface EventRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: Date;
  capacity: number;
  registered_count: number;
  created_at: Date;
  updated_at: Date;
}

export interface RegistrationRow {
  id: string;
  event_id: string;
  participant_name: string;
  participant_email: string;
  cancellation_token: string;
  created_at: Date;
}

// API-facing shapes (camelCase). Each DTO carries both this API's richer
// field names (title/startsAt, participantName/participantEmail) and the
// assignment brief's literal field names (name/date, name/email) as plain
// aliases of the same value, so a client coded against either naming works.
export interface EventDto {
  id: string;
  title: string;
  name: string;
  description: string | null;
  location: string | null;
  startsAt: string;
  date: string;
  capacity: number;
  registeredCount: number;
  remainingSpots: number;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationDto {
  id: string;
  eventId: string;
  participantName: string;
  name: string;
  participantEmail: string;
  email: string;
  createdAt: string;
}

export function toEventDto(row: EventRow): EventDto {
  const startsAt = row.starts_at.toISOString();
  return {
    id: row.id,
    title: row.title,
    name: row.title,
    description: row.description,
    location: row.location,
    startsAt,
    date: startsAt,
    capacity: row.capacity,
    registeredCount: row.registered_count,
    remainingSpots: row.capacity - row.registered_count,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function toRegistrationDto(row: RegistrationRow): RegistrationDto {
  return {
    id: row.id,
    eventId: row.event_id,
    participantName: row.participant_name,
    name: row.participant_name,
    participantEmail: row.participant_email,
    email: row.participant_email,
    createdAt: row.created_at.toISOString(),
  };
}

// Returned ONLY from the create-registration response (201). The token is a
// one-time secret the registrant must hold on to in order to self-service
// cancel later (DELETE .../registrations/:id with header
// `X-Cancellation-Token: <this value>`) — it is never included in
// toRegistrationDto's shape, so GET /events/:id/registrations never leaks it
// to anyone else who can view the event.
export interface RegistrationCreatedDto extends RegistrationDto {
  cancellationToken: string;
}

export function toRegistrationCreatedDto(row: RegistrationRow): RegistrationCreatedDto {
  return { ...toRegistrationDto(row), cancellationToken: row.cancellation_token };
}
