/**
 * Adds a pre-approved "registrants" allowlist (`users`). Per a deliberate
 * product decision, registering for ANY event now requires the
 * `participantEmail` to appear here first — including when an organizer
 * (admin) registers someone on their behalf. There is still no
 * password/session system (see README "Ownership model for
 * cancellation") — this is an *allowlist*, not an account system: it
 * answers "is this email permitted to register at all," nothing more.
 *
 * Each row's `email` column holds either:
 *   - a literal email address (e.g. "jane@acme.test") — exactly that
 *     person is allowed, or
 *   - a domain wildcard, written as "*@domain.tld" (e.g. "*@acme.test") —
 *     anyone at that domain is allowed, so an admin doesn't have to add
 *     every employee of a trusted organization one by one.
 *
 * Seeded here with a single wildcard row for the bundled test panel's/
 * test suite's conventional demo domain, so the panel and `npm test` keep
 * working out of the box. Real deployments add real entries via
 * `POST /api/v1/admin/users` instead of relying on this seed.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('email', 320).notNullable();
    table.string('name', 200);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.raw('CREATE UNIQUE INDEX uq_users_email_lower ON users (LOWER(email))');

  // Accept either a real email address or a "*@domain.tld" wildcard.
  await knex.raw(`
    ALTER TABLE users
      ADD CONSTRAINT chk_users_email_format
      CHECK (
        email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$'
        OR email ~* '^\\*@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$'
      )
  `);

  await knex('users').insert({
    email: '*@example.com',
    name: 'Demo/test domain (pre-approved — covers the bundled test panel & test suite)',
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('users');
};
