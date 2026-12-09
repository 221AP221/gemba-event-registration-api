import { Knex } from 'knex';
import { db } from '../db/knex';
import { EventRow } from '../db/types';
import { CapacityBelowRegisteredError, NotFoundError } from '../errors/AppError';
import {
  CreateEventInput,
  ListEventsQuery,
  ListRegistrationsQuery,
  UpdateEventInput,
} from '../schemas/event.schema';

const POSTGRES_CHECK_VIOLATION = '23514';

const ORDER_BY: Record<ListEventsQuery['sort'], [string, 'asc' | 'desc']> = {
  createdAt_desc: ['created_at', 'desc'],
  startsAt_asc: ['starts_at', 'asc'],
  startsAt_desc: ['starts_at', 'desc'],
};

function isCapacityCheckViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: string }).code === POSTGRES_CHECK_VIOLATION &&
    (err as { constraint?: string }).constraint === 'chk_events_registered_count_lte_capacity'
  );
}

export class EventService {
  constructor(private readonly conn: Knex = db) {}

  async create(input: CreateEventInput): Promise<EventRow> {
    const [row] = await this.conn('events')
      .insert({
        title: input.title,
        description: input.description ?? null,
        location: input.location ?? null,
        starts_at: input.startsAt,
        capacity: input.capacity,
      })
      .returning('*');
    return row as EventRow;
  }

  async list(query: ListEventsQuery): Promise<{ items: EventRow[]; total: number; page: number; pageSize: number }> {
    const base = this.conn('events').modify((qb) => {
      if (query.upcomingOnly) {
        qb.where('starts_at', '>=', this.conn.fn.now());
      }
      if (query.search) {
        const term = `%${query.search}%`;
        qb.where((w) => {
          w.whereILike('title', term).orWhereILike('location', term).orWhereILike('description', term);
        });
      }
    });

    const countRow = await base.clone().count<{ count: string }[]>('* as count').first();
    const total = Number(countRow?.count ?? 0);

    const [sortColumn, sortDirection] = ORDER_BY[query.sort];
    const items = (await base
      .clone()
      .orderBy(sortColumn, sortDirection)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize)) as EventRow[];

    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async getById(id: string): Promise<EventRow> {
    const row = (await this.conn('events').where({ id }).first()) as EventRow | undefined;
    if (!row) throw new NotFoundError('Event');
    return row;
  }

  /**
   * Updating `capacity` is the one field that can conflict with existing
   * data: shrinking it below the number of people already registered would
   * violate the `chk_events_registered_count_lte_capacity` DB constraint.
   * This is guarded in two layers — a fast, clear pre-check against the
   * current registered_count (covers the overwhelming common case with a
   * clean 409 and an exact message), and the DB constraint itself as a
   * safety net for the rare race where a registration lands concurrently
   * between the pre-check and this UPDATE; that race is still caught below
   * and converted to the same clean error, never left to surface as a raw
   * unhandled 500.
   */
  async update(id: string, input: UpdateEventInput): Promise<EventRow> {
    const patch: Record<string, unknown> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description;
    if (input.location !== undefined) patch.location = input.location;
    if (input.startsAt !== undefined) patch.starts_at = input.startsAt;
    if (input.capacity !== undefined) patch.capacity = input.capacity;
    patch.updated_at = this.conn.fn.now();

    if (input.capacity !== undefined) {
      const current = (await this.conn('events').where({ id }).first('registered_count')) as
        | { registered_count: number }
        | undefined;
      if (!current) throw new NotFoundError('Event');
      if (input.capacity < current.registered_count) {
        throw new CapacityBelowRegisteredError(current.registered_count);
      }
    }

    try {
      const [row] = (await this.conn('events').where({ id }).update(patch).returning('*')) as EventRow[];
      if (!row) throw new NotFoundError('Event');
      return row;
    } catch (err) {
      if (isCapacityCheckViolation(err)) {
        const current = (await this.conn('events').where({ id }).first('registered_count')) as
          | { registered_count: number }
          | undefined;
        throw new CapacityBelowRegisteredError(current?.registered_count ?? (input.capacity as number));
      }
      throw err;
    }
  }

  async delete(id: string): Promise<void> {
    const count = await this.conn('events').where({ id }).del();
    if (count === 0) throw new NotFoundError('Event');
  }

  async listRegistrations(eventId: string, query: ListRegistrationsQuery) {
    await this.getById(eventId);

    const base = this.conn('registrations').where({ event_id: eventId });
    const countRow = await base.clone().count<{ count: string }[]>('* as count').first();
    const total = Number(countRow?.count ?? 0);

    const items = await base
      .clone()
      .orderBy('created_at', 'asc')
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);

    return { items, total, page: query.page, pageSize: query.pageSize };
  }
}

export const eventService = new EventService();
