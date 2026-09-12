'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('SourceOwnershipTags', {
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
      ownerId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'Users', key: 'id' },
        onDelete: 'RESTRICT',
      },
      ownerDisplayName: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      ownerOrg: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      sourceType: {
        type: Sequelize.ENUM('original_capture', 'derived', 'licensed', 'synthetic'),
        allowNull: false,
      },
      contentHash: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      parentTagId: {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'SourceOwnershipTags', key: 'id' },
        onDelete: 'SET NULL',
      },
      consentRecordId: {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'ConsentRecords', key: 'id' },
        onDelete: 'SET NULL',
      },
      capturedAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      redactedFields: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      status: {
        type: Sequelize.ENUM('active', 'redacted', 'superseded'),
        allowNull: false,
        defaultValue: 'active',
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

    await queryInterface.addIndex('SourceOwnershipTags', ['subjectId']);
    await queryInterface.addIndex('SourceOwnershipTags', ['ownerId']);
    await queryInterface.addIndex('SourceOwnershipTags', ['parentTagId']);
    await queryInterface.addIndex('SourceOwnershipTags', ['consentRecordId']);
    await queryInterface.addIndex('SourceOwnershipTags', ['contentHash']);
    await queryInterface.addIndex('SourceOwnershipTags', ['status']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('SourceOwnershipTags');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_SourceOwnershipTags_sourceType";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_SourceOwnershipTags_status";');
  },
};
