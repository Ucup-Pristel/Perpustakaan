'use strict';

/**
 * Fase 5: login Google.
 * `users.google_sub` menyimpan ID akun Google (klaim `sub`), unik dan boleh
 * kosong untuk akun email/password. Kolom password_hash tetap NOT NULL: akun
 * yang dibuat lewat Google diberi hash dari password acak yang tidak diketahui
 * siapa pun, dan bisa memasang password sendiri lewat "Lupa password".
 */
exports.up = async function up(knex) {
  if (!(await knex.schema.hasColumn('users', 'google_sub'))) {
    await knex.raw('ALTER TABLE ?? ADD COLUMN ?? varchar(255)', ['users', 'google_sub']);
  }
  await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS ?? ON ?? (??)', ['users_google_sub_unique', 'users', 'google_sub']);
};

exports.down = async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS ??', ['users_google_sub_unique']);
  if (await knex.schema.hasColumn('users', 'google_sub')) {
    await knex.raw('ALTER TABLE ?? DROP COLUMN ??', ['users', 'google_sub']);
  }
};
