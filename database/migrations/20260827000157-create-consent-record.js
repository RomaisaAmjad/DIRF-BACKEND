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
      requestingAppId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'ClientApplications', key: 'id' },
        onDelete: 'RESTRICT',
      },
      scope: {
        type: Sequelize.ENUM('voice_clone', 'face_clone', 'behavioral_model', 'training_use', 'commercial_use', 'export'),
        allowNull: false,
      },
      status: {
        type: Sequelize.ENUM('pending', 'granted', 'denied', 'revoked', 'expired'),
        defaultValue: 'pending',
      },
      grantedAt: {
        type: Sequelize.DATE
      },
      expiresAt: {
        type: Sequelize.DATE
      },
      revokedAt: {
        type: Sequelize.DATE
      },
      jwtJti: {
        type: Sequelize.STRING,
        unique: true,
      },
      jwtToken: {
        type: Sequelize.TEXT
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
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    });
    await queryInterface.addIndex('ConsentRecords', ['subjectId']);
    await queryInterface.addIndex('ConsentRecords', ['status']);
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('ConsentRecords');
  }
};