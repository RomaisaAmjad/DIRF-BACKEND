'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class ExfiltrationIncident extends Model {
    static associate(models) {
      if (models.ClientApplication) {
        ExfiltrationIncident.belongsTo(models.ClientApplication, {
          foreignKey: 'clientAppId',
          as: 'clientApplication',
        });
      }
    }
  }

  ExfiltrationIncident.init({
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    clientAppId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    actorId: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    actorType: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    ruleTriggered: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    requestCount: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    threshold: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    windowSeconds: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 60,
    },
    severity: {
      type: DataTypes.ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'),
      allowNull: false,
      defaultValue: 'MEDIUM',
    },
    status: {
      type: DataTypes.ENUM('detected', 'investigating', 'blocked', 'resolved'),
      allowNull: false,
      defaultValue: 'detected',
    },
    actionTaken: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: 'logged',
    },
    evidence: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
    },
    cooldownUntil: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    resolvedBy: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    resolvedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    resolutionNotes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'ExfiltrationIncident',
    tableName: 'ExfiltrationIncidents',
  });

  return ExfiltrationIncident;
};
