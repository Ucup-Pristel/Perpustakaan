'use strict';

/**
 * Fase 6: fondasi koleksi publik.
 * - `contents.license` dan `contents.source_name` (sumber_url sudah ada).
 * - tabel `submissions`: kiriman role Community (pengguna atau bot) yang
 *   menunggu review admin. Kiriman tidak pernah masuk `contents` sebelum
 *   disetujui, jadi semua jalur baca publik (Express dan rust/reader) tidak
 *   perlu filter status.
 */
exports.up = async function up(knex) {
  for (const column of ['license', 'source_name']) {
    if (!(await knex.schema.hasColumn('contents', column))) {
      await knex.raw('ALTER TABLE ?? ADD COLUMN ?? varchar(255)', ['contents', column]);
    }
  }

  if (!(await knex.schema.hasTable('submissions'))) {
    await knex.schema.createTable('submissions', (t) => {
      t.increments('id').primary();
      t.integer('submitted_by').references('id').inTable('users').onDelete('SET NULL');
      t.string('status').notNullable().defaultTo('pending'); // pending | approved | rejected
      t.integer('sub_field_id').references('id').inTable('sub_fields').onDelete('SET NULL');
      t.string('title').notNullable();
      t.string('author');
      t.text('description');
      t.string('language').notNullable().defaultTo('id');
      t.text('tags');
      t.integer('page_count');
      t.string('license');
      t.string('source_name');
      t.text('source_url');
      t.text('file_url').notNullable();
      t.text('cover_url');
      t.text('review_note');
      t.integer('reviewed_by').references('id').inTable('users').onDelete('SET NULL');
      t.timestamp('reviewed_at');
      t.integer('content_id').references('id').inTable('contents').onDelete('SET NULL');
      t.timestamp('created_at').defaultTo(knex.fn.now());
      t.timestamp('updated_at').defaultTo(knex.fn.now());
      t.index(['status', 'id'], 'submissions_status_id_idx');
      t.index(['submitted_by', 'id'], 'submissions_submitter_idx');
    });
  }
};

exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('submissions');
  for (const column of ['source_name', 'license']) {
    if (await knex.schema.hasColumn('contents', column)) {
      await knex.raw('ALTER TABLE ?? DROP COLUMN ??', ['contents', column]);
    }
  }
};
