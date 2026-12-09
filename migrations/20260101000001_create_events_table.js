/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.raw('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');

  await knex.schema.createTable('events', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('title', 200).notNullable();
    table.text('description');
    table.string('location', 200);
    table.timestamp('starts_at', { useTz: true }).notNullable();
    table.integer('capacity').notNullable();
    // Denormalized counter, kept in sync with registrations in the same
    // transaction that creates/removes a registration. See
    // RegistrationService — this lets us enforce capacity with a single
    // atomic conditional UPDATE instead of SELECT ... FOR UPDATE + COUNT(*).
    table.integer('registered_count').notNullable().defaultTo(0);
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });

  await knex.schema.alterTable('events', (table) => {
    table.index('starts_at', 'idx_events_starts_at');
  });

  // Data-integrity guarantees that must hold regardless of which code path
  // writes to this table (defense in depth beyond the application layer).
  await knex.raw(`
    ALTER TABLE events
      ADD CONSTRAINT chk_events_capacity_positive CHECK (capacity > 0),
      ADD CONSTRAINT chk_events_registered_count_nonneg CHECK (registered_count >= 0),
      ADD CONSTRAINT chk_events_registered_count_lte_capacity CHECK (registered_count <= capacity)
  `);
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('events');
};
