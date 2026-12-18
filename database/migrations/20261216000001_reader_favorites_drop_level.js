'use strict';

/**
 * Fase 4 (reader UX):
 * - tabel `favorites` (buku yang ditandai user, butuh login);
 * - kolom `contents.level` (Level 1-4) dihapus beserta index-nya.
 *
 * DROP COLUMN memakai ALTER TABLE asli (PostgreSQL, SQLite >= 3.35), bukan
 * rebuild tabel ala Knex: migrasi berjalan di dalam transaksi, di mana SQLite
 * tidak bisa mematikan foreign_keys, sehingga DROP TABLE contents saat rebuild
 * akan ikut menghapus notes/reading_progress lewat ON DELETE CASCADE.
 */
exports.up = async function up(knex) {
  if (!(await knex.schema.hasTable('favorites'))) {
    await knex.schema.createTable('favorites', (t) => {
      t.increments('id').primary();
      t.integer('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
      t.integer('content_id').notNullable().references('id').inTable('contents').onDelete('CASCADE');
      t.timestamp('created_at').defaultTo(knex.fn.now());
      t.unique(['user_id', 'content_id'], { indexName: 'favorites_user_content_unique' });
    });
  }

  await knex.raw('DROP INDEX IF EXISTS ??', ['contents_sub_field_level_idx']);
  await knex.raw('CREATE INDEX IF NOT EXISTS ?? ON ?? (??)', ['contents_sub_field_idx', 'contents', 'sub_field_id']);
  if (await knex.schema.hasColumn('contents', 'level')) {
    await knex.raw('ALTER TABLE ?? DROP COLUMN ??', ['contents', 'level']);
  }
};

// Nilai level lama tidak bisa dikembalikan; kolomnya dibuat ulang kosong.
exports.down = async function down(knex) {
  if (!(await knex.schema.hasColumn('contents', 'level'))) {
    await knex.raw('ALTER TABLE ?? ADD COLUMN ?? integer', ['contents', 'level']);
  }
  await knex.raw('DROP INDEX IF EXISTS ??', ['contents_sub_field_idx']);
  await knex.raw('CREATE INDEX IF NOT EXISTS ?? ON ?? (??, ??)', ['contents_sub_field_level_idx', 'contents', 'sub_field_id', 'level']);
  await knex.schema.dropTableIfExists('favorites');
};
