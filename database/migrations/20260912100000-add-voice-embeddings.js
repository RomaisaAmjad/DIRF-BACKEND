'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    try {
      await queryInterface.sequelize.query('CREATE EXTENSION IF NOT EXISTS vector;');
      await queryInterface.sequelize.query(
        'ALTER TABLE "IdentitySubjects" ADD COLUMN IF NOT EXISTS "voiceEmbedding" vector(192);'
      );
      await queryInterface.sequelize.query(
        'CREATE INDEX IF NOT EXISTS "identity_subjects_voice_embedding_hnsw_idx" '
        + 'ON "IdentitySubjects" USING hnsw ("voiceEmbedding" vector_cosine_ops);'
      );
    } catch (err) {
      console.warn(
        '[MIGRATION WARNING] pgvector extension is not installed in the local PostgreSQL instance. '
        + 'Voice embedding vector column on IdentitySubjects will be skipped until pgvector is installed: '
        + err.message
      );
    }
  },

  async down(queryInterface) {
    try {
      await queryInterface.sequelize.query(
        'DROP INDEX IF EXISTS "identity_subjects_voice_embedding_hnsw_idx";'
      );
      await queryInterface.sequelize.query(
        'ALTER TABLE "IdentitySubjects" DROP COLUMN IF EXISTS "voiceEmbedding";'
      );
    } catch (err) {
      console.warn('[MIGRATION WARNING] Failed to drop voiceEmbedding column/index:', err.message);
    }
  },
};