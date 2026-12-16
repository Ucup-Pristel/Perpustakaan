'use strict';

/**
 * Fase 7: bot pengumpul buku. `submissions.external_ref` = "<sumber>:<id>"
 * (mis. "archive:alice00carr"). Unik, supaya bot tidak mengirim buku yang sama
 * dua kali, termasuk yang dulu sudah ditolak.
 */
exports.up = async function up(knex) {
  if (!(await knex.schema.hasColumn('submissions', 'external_ref'))) {
    await knex.raw('ALTER TABLE ?? ADD COLUMN ?? varchar(255)', ['submissions', 'external_ref']);
  }
  await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS ?? ON ?? (??)', ['submissions_external_ref_unique', 'submissions', 'external_ref']);
};

exports.down = async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS ??', ['submissions_external_ref_unique']);
  if (await knex.schema.hasColumn('submissions', 'external_ref')) {
    await knex.raw('ALTER TABLE ?? DROP COLUMN ??', ['submissions', 'external_ref']);
  }
};
