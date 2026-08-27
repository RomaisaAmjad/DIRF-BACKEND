'use strict';
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('DataAccessLogs', {
      id: {
        allowNull: false,
        primaryKey: true,
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
      },
      tableName: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      recordId: {
        type: Sequelize.UUID
      },
      operation: {
        type: Sequelize.ENUM('SELECT', 'INSERT', 'UPDATE', 'DELETE'),
        allowNull: false,
      },
      actorType: {
        type: Sequelize.STRING
      },
      actorId: {
        type: Sequelize.UUID,
        references: { model: 'ClientApplications', key: 'id' },
        onDelete: 'SET NULL',
      },
      clientAppId: {
        type: Sequelize.UUID
      },
      oldData: {
        type: Sequelize.JSONB
      },
      newData: {
        type: Sequelize.JSONB
      },
      ipAddress: {
        type: Sequelize.STRING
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
    await queryInterface.addIndex('DataAccessLogs', ['tableName', 'recordId']);
  },
  async down(queryInterface, Sequelize) {
    await queryInterface.dropTable('DataAccessLogs');
  }
};