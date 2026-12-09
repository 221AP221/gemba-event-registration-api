/**
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.createTable('registrations', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('event_id')
      .notNullable()
      .references('id')
      .inTable('events')
      .onDelete('CASCADE');
    table.string('participant_name', 200).notNullable();
    table.string('participant_email', 320).notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    // The actual duplicate-registration guard: one row per (event, email).
    table.unique(['event_id', 'participant_email'], { indexName: 'uq_event_participant_email' });
  });

  await knex.schema.alterTable('registrations', (table) => {
    table.index('event_id', 'idx_registrations_event_id');
  });

  await knex.raw(`
    ALTER TABLE registrations
      ADD CONSTRAINT chk_registrations_email_format
      CHECK (participant_email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$')
  `);
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('registrations');
};
