'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('DeletionRequests', {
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
      userId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'Users', key: 'id' },
        onDelete: 'RESTRICT',
      },
      status: {
        type: Sequelize.ENUM('pending', 'processing', 'completed', 'failed'),
        allowNull: false,
        defaultValue: 'pending',
      },
      reason: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      requestedAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      completedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      summary: {
        type: Sequelize.JSONB,
        allowNull: true,
      },
      failureReason: {
        type: Sequelize.TEXT,
        allowNull: true,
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

    await queryInterface.addIndex('DeletionRequests', ['subjectId', 'status']);
    await queryInterface.addIndex('DeletionRequests', ['userId']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('DeletionRequests');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_DeletionRequests_status";');
  },
};
