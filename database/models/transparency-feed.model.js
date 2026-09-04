'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class TransparencyFeed extends Model {
    static associate(models) {
      // future: could belong to IdentitySubject via subjectId
    }
  }

  TransparencyFeed.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      subjectId: {
        type: DataTypes.UUID,
        allowNull: false,
      },
      sourceModule: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      action: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      decision: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      entityType: {
        type: DataTypes.TEXT,
      },
      entityId: {
        type: DataTypes.UUID,
      },
      actorType: {
        type: DataTypes.TEXT,
      },
      actorId: {
        type: DataTypes.UUID,
      },
      details: {
        type: DataTypes.JSONB,
        defaultValue: {},
      },
      occurredAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      isRead: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
    },
    {
      sequelize,
      modelName: 'TransparencyFeed',
      tableName: 'TransparencyFeeds',
      timestamps: true,
      updatedAt: false, // append-only feed, no updatedAt column
    }
  );

  return TransparencyFeed;
};