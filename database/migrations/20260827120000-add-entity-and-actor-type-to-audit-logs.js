'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('AuditLogs', 'entityType', {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await queryInterface.addColumn('AuditLogs', 'entityId', {
      type: Sequelize.UUID,
      allowNull: true,
    });
    await queryInterface.addColumn('AuditLogs', 'actorType', {
      type: Sequelize.STRING,
      allowNull: false,
      defaultValue: 'system',
    });
    await queryInterface.addIndex('AuditLogs', ['entityType', 'entityId']);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('AuditLogs', 'actorType');
    await queryInterface.removeColumn('AuditLogs', 'entityId');
    await queryInterface.removeColumn('AuditLogs', 'entityType');
  },
};