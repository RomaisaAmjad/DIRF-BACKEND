'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const tables = await queryInterface.showAllTables();
    const tableExists = tables.includes('RoyaltyRecords') || tables.includes('royaltyrecords');

    if (!tableExists) {
      await queryInterface.createTable('RoyaltyRecords', {
        id: {
          type: Sequelize.UUID,
          defaultValue: Sequelize.UUIDV4,
          primaryKey: true,
          allowNull: false,
        },
        subjectId: {
          type: Sequelize.UUID,
          allowNull: false,
          references: { model: 'IdentitySubjects', key: 'id' },
          onDelete: 'RESTRICT',
        },
        auditLogId: { type: Sequelize.INTEGER, allowNull: true },
        clientAppId: {
          type: Sequelize.UUID,
          allowNull: true,
          references: { model: 'ClientApplications', key: 'id' },
          onDelete: 'SET NULL',
        },
        amount: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0.00 },
        status: {
          type: Sequelize.ENUM('pending', 'paid', 'rejected'),
          allowNull: false,
          defaultValue: 'pending',
        },
        usageType: {
          type: Sequelize.STRING,
          allowNull: false,
          defaultValue: 'voice_commercial_synthesis',
        },
        rateFormula: {
          type: Sequelize.STRING,
          allowNull: false,
          defaultValue: 'standard_commercial_rate',
        },
        isCommercial: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
        idempotencyKey: { type: Sequelize.STRING, allowNull: true, unique: true },
        paidAt: { type: Sequelize.DATE, allowNull: true },
        settlementHash: { type: Sequelize.STRING, allowNull: true },
        createdAt: { type: Sequelize.DATE, allowNull: false },
        updatedAt: { type: Sequelize.DATE, allowNull: false },
      });

      await queryInterface.addIndex('RoyaltyRecords', ['subjectId']);
      await queryInterface.addIndex('RoyaltyRecords', ['status']);
    } else {
      const columns = await queryInterface.describeTable('RoyaltyRecords');
      const optionalColumns = {
        paidAt: { type: Sequelize.DATE, allowNull: true },
        settlementHash: { type: Sequelize.STRING, allowNull: true },
        clientAppId: { type: Sequelize.UUID, allowNull: true },
        isCommercial: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
        idempotencyKey: { type: Sequelize.STRING, allowNull: true, unique: true },
      };

      for (const [name, definition] of Object.entries(optionalColumns)) {
        if (!columns[name]) {
          await queryInterface.addColumn('RoyaltyRecords', name, definition);
        }
      }
    }
  },

  async down() {
    throw new Error('This historical migration is retained to protect existing royalty data.');
  },
};
