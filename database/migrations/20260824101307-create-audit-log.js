'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('AuditLogs', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      action: { type: Sequelize.STRING, allowNull: false },
      actorId: {
        type: Sequelize.STRING
      },
      details: {
        type: Sequelize.JSONB
      },
      previousHash: { type: Sequelize.STRING, allowNull: false, defaultValue: 'GENESIS' },
      hash: { 
        type: Sequelize.STRING, allowNull: false 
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
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('AuditLogs');
  }
};