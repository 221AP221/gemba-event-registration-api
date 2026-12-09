import { Knex } from 'knex';
import { db } from '../db/knex';
import { DuplicateUserError } from '../errors/AppError';

const POSTGRES_UNIQUE_VIOLATION = '23505';

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === POSTGRES_UNIQUE_VIOLATION;
}

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  created_at: Date;
}

export interface UserDto {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
}

export function toUserDto(row: UserRow): UserDto {
  return { id: row.id, email: row.email, name: row.name, createdAt: row.created_at.toISOString() };
}

/**
 * The pre-approved "who is allowed to register for events at all" list
 * (see migration 20260101000004). This is deliberately separate from
 * `RegistrationService` (which owns per-registration ownership/cancellation)
 * — this service only ever answers "is this email on the list."
 */
export class UserService {
  constructor(private readonly conn: Knex = db) {}

  /**
   * True if `email` is explicitly listed, OR a "*@domain" wildcard row
   * covers its domain. Case-insensitive/trimmed, same convention as every
   * other email comparison in this codebase.
   */
  async isEmailAllowed(email: string): Promise<boolean> {
    const normalized = email.trim().toLowerCase();
    const atIndex = normalized.lastIndexOf('@');
    if (atIndex === -1) return false;
    const domain = normalized.slice(atIndex + 1);
    const row = await this.conn('users')
      .where((qb) => {
        qb.whereRaw('LOWER(email) = ?', [normalized]).orWhereRaw('LOWER(email) = ?', [`*@${domain}`]);
      })
      .first('id');
    return !!row;
  }

  async create(input: { email: string; name?: string }): Promise<UserRow> {
    try {
      const [row] = (await this.conn('users')
        .insert({ email: input.email.trim(), name: input.name?.trim() || null })
        .returning('*')) as UserRow[];
      return row;
    } catch (err) {
      if (isUniqueViolation(err)) throw new DuplicateUserError();
      throw err;
    }
  }

  async list(): Promise<UserRow[]> {
    return (await this.conn('users').orderBy('created_at', 'desc')) as UserRow[];
  }
}

export const userService = new UserService();
