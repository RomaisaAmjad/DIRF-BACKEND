'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('AssetRightsPolicies', {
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
      // --- Permission flags (individual boolean toggles) ---
      allowResale: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      allowTransfer: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      royaltyRequired: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      // --- Status: 'active' | 'revoked', default 'active' ---
      status: {
        type: Sequelize.ENUM('active', 'revoked'),
        allowNull: false,
        defaultValue: 'active',
      },
      effectiveAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      revokedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      policyVersion: {
        type: Sequelize.INTEGER,
        defaultValue: 1,
      },
      notes: {
        type: Sequelize.TEXT,
        allowNull: true,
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
    await queryInterface.addIndex('AssetRightsPolicies', ['subjectId']);
    await queryInterface.addIndex('AssetRightsPolicies', ['status']);
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('AssetRightsPolicies');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_AssetRightsPolicies_status";');
  },
};
