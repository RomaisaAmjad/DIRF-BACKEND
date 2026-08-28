'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('ConsentRecords', {
      id: {
        allowNull: false,
        primaryKey: true,
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
      },
      subjectId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'IdentitySubjects', key: 'id' },
        onDelete: 'RESTRICT',
      },
      // requestingAppId is optional for user-driven consent (nullable)
      requestingAppId: {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'ClientApplications', key: 'id' },
        onDelete: 'RESTRICT',
      },
      // --- Permission flags (individual boolean toggles) ---
      allowVoiceVerification: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      allowAiTraining: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      allowCommercialUse: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      // --- Status: 'granted' | 'revoked' | 'expired', default 'revoked' ---
      status: {
        type: Sequelize.ENUM('granted', 'revoked', 'expired'),
        allowNull: false,
        defaultValue: 'revoked',
      },
      grantedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      expiresAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      revokedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      jwtJti: {
        type: Sequelize.STRING,
        unique: true,
        allowNull: true,
      },
      jwtToken: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      consentVersion: {
        type: Sequelize.INTEGER,
        defaultValue: 1,
      },
      metadata: {
        type: Sequelize.JSONB,
        defaultValue: {},
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });
    await queryInterface.addIndex('ConsentRecords', ['subjectId']);
    await queryInterface.addIndex('ConsentRecords', ['status']);
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('ConsentRecords');
    // Clean up the ENUM type (PostgreSQL)
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_ConsentRecords_status";');
  },
};