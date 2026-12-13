'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const policyColumns = await queryInterface.describeTable('AssetRightsPolicies');
    const appColumns = await queryInterface.describeTable('ClientApplications');
    const royaltyColumns = await queryInterface.describeTable('RoyaltyRecords');

    if (!policyColumns.allowCommercialUse) {
      await queryInterface.addColumn('AssetRightsPolicies', 'allowCommercialUse', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
    if (!appColumns.commercialUseEnabled) {
      await queryInterface.addColumn('ClientApplications', 'commercialUseEnabled', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
    if (!royaltyColumns.currency) {
      await queryInterface.addColumn('RoyaltyRecords', 'currency', {
        type: Sequelize.STRING(3),
        allowNull: false,
        defaultValue: 'USD',
      });
    }
    if (!royaltyColumns.settledAt) {
      await queryInterface.addColumn('RoyaltyRecords', 'settledAt', {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }
    if (!royaltyColumns.settledBy) {
      await queryInterface.addColumn('RoyaltyRecords', 'settledBy', {
        type: Sequelize.UUID,
        allowNull: true,
      });
    }
  },

  async down() {
    throw new Error('This migration is intentionally irreversible to protect policy and settlement history.');
  },
};
