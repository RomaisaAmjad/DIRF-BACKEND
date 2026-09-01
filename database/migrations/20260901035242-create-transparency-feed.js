'use strict';
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('TransparencyFeeds', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
      },
      subjectId: {
        type: Sequelize.UUID,
        allowNull: false,
      },
      sourceModule: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      action: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      decision: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      entityType: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      entityId: {
        type: Sequelize.UUID,
        allowNull: true,
      },
      actorType: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      actorId: {
        type: Sequelize.UUID,
        allowNull: true,
      },
      details: {
        type: Sequelize.JSONB,
        defaultValue: {},
      },
      occurredAt: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      isRead: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.NOW,
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('TransparencyFeeds');
  },
};