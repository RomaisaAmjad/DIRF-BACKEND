'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    for (const table of ['Users', 'IdentitySubjects', 'ClientApplications', 'ConsentRecords', 'DataAccessLogs']) {
      await queryInterface.changeColumn(table, 'id', {
        type: Sequelize.UUID,
        allowNull: false,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
      });
    }
  },

  async down(queryInterface, Sequelize) {
    for (const table of ['Users', 'IdentitySubjects', 'ClientApplications', 'ConsentRecords', 'DataAccessLogs']) {
      await queryInterface.changeColumn(table, 'id', {
        type: Sequelize.UUID,
        allowNull: false,
        defaultValue: null,
      });
    }
  },
};