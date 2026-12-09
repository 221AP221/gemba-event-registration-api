/**
 * Adds a per-registration secret token used to authorize self-service
 * cancellation (see RegistrationService.cancel). A registrant must present
 * this token (returned once, in the create-registration response) to cancel
 * their own registration; an organizer can instead present the admin key
 * (ADMIN_API_KEY) to cancel any registration.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  await knex.schema.alterTable('registrations', (table) => {
    table.uuid('cancellation_token').notNullable().defaultTo(knex.raw('gen_random_uuid()'));
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.alterTable('registrations', (table) => {
    table.dropColumn('cancellation_token');
  });
};
