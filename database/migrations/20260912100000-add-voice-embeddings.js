'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query('CREATE EXTENSION IF NOT EXISTS vector;');
    await queryInterface.sequelize.query(
      'ALTER TABLE "IdentitySubjects" ADD COLUMN "voiceEmbedding" vector(192);'
    );
    await queryInterface.sequelize.query(
      'CREATE INDEX "identity_subjects_voice_embedding_hnsw_idx" '
      + 'ON "IdentitySubjects" USING hnsw ("voiceEmbedding" vector_cosine_ops);'
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      'DROP INDEX IF EXISTS "identity_subjects_voice_embedding_hnsw_idx";'
    );
    await queryInterface.sequelize.query(
      'ALTER TABLE "IdentitySubjects" DROP COLUMN IF EXISTS "voiceEmbedding";'
    );
  },
};