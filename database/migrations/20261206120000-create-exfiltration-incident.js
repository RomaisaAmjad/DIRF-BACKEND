'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('ExfiltrationIncidents', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
        allowNull: false,
      },
      clientAppId: {
        type: Sequelize.UUID,
        allowNull: true,
        references: {
          model: 'ClientApplications',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      actorId: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      actorType: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      ruleTriggered: {
        type: Sequelize.STRING,
        allowNull: false,
      },
      requestCount: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      threshold: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      windowSeconds: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 60,
      },
      severity: {
        type: Sequelize.ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'),
        allowNull: false,
        defaultValue: 'MEDIUM',
      },
      status: {
        type: Sequelize.ENUM('detected', 'investigating', 'blocked', 'resolved'),
        allowNull: false,
        defaultValue: 'detected',
      },
      actionTaken: {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: 'logged',
      },
      evidence: {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: {},
      },
      cooldownUntil: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      resolvedBy: {
        type: Sequelize.STRING,
        allowNull: true,
      },
      resolvedAt: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      resolutionNotes: {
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

    await queryInterface.addIndex('ExfiltrationIncidents', ['clientAppId', 'ruleTriggered', 'cooldownUntil'], {
      name: 'exfiltration_incidents_dedup_idx',
    });
    await queryInterface.addIndex('ExfiltrationIncidents', ['status', 'createdAt'], {
      name: 'exfiltration_incidents_status_created_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('ExfiltrationIncidents');
  },
};
