'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class DeletionRequest extends Model {
    static associate(models) {
      if (models.IdentitySubject) {
        DeletionRequest.belongsTo(models.IdentitySubject, {
          foreignKey: 'subjectId',
          as: 'subject',
        });
      }
      if (models.User) {
        DeletionRequest.belongsTo(models.User, {
          foreignKey: 'userId',
          as: 'user',
        });
      }
    }
  }

  DeletionRequest.init(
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
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
      },
      status: {
        type: DataTypes.ENUM('pending', 'processing', 'completed', 'failed'),
        allowNull: false,
        defaultValue: 'pending',
      },
      reason: {
        type: DataTypes.TEXT,
        allowNull: true,
        validate: {
          len: [0, 500],
        },
      },
      requestedAt: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      completedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      summary: {
        type: DataTypes.JSONB,
        allowNull: true,
      },
      failureReason: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: 'DeletionRequest',
      tableName: 'DeletionRequests',
      timestamps: true,
    }
  );

  return DeletionRequest;
};
