'use strict';

/**
 * Fase 8: EPUB dan jurnal.
 * - contents/submissions: `kind` (book | journal), `doi`, `publication`
 *   (nama jurnal/terbitan). Abstrak jurnal memakai kolom `description`.
 *   `content_type` (pdf | epub) sudah ada di contents, ditambah di submissions.
 * - reading_progress.position: lokasi EPUB (CFI). `last_page` untuk EPUB
 *   berisi persentase 1-100.
 */
const add = async (knex, table, column, type) => {
  if (!(await knex.schema.hasColumn(table, column))) {
    await knex.raw(`ALTER TABLE ?? ADD COLUMN ?? ${type}`, [table, column]);
  }
};
const drop = async (knex, table, column) => {
  if (await knex.schema.hasColumn(table, column)) await knex.raw('ALTER TABLE ?? DROP COLUMN ??', [table, column]);
};

exports.up = async function up(knex) {
  for (const table of ['contents', 'submissions']) {
    await add(knex, table, 'kind', "varchar(20) NOT NULL DEFAULT 'book'");
    await add(knex, table, 'doi', 'varchar(255)');
    await add(knex, table, 'publication', 'varchar(255)');
  }
  await add(knex, 'submissions', 'content_type', "varchar(20) NOT NULL DEFAULT 'pdf'");
  await add(knex, 'reading_progress', 'position', 'text');
  await knex.raw('CREATE INDEX IF NOT EXISTS ?? ON ?? (??)', ['contents_kind_idx', 'contents', 'kind']);
};

exports.down = async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS ??', ['contents_kind_idx']);
  await drop(knex, 'reading_progress', 'position');
  await drop(knex, 'submissions', 'content_type');
  for (const table of ['submissions', 'contents']) {
    for (const column of ['publication', 'doi', 'kind']) await drop(knex, table, column);
  }
};
