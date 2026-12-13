'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class RoyaltyRecord extends Model {
    /**
     * Helper method for defining associations.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      if (models.IdentitySubject) {
        RoyaltyRecord.belongsTo(models.IdentitySubject, { foreignKey: 'subjectId', as: 'subject' });
      }
      if (models.AuditLog) {
        RoyaltyRecord.belongsTo(models.AuditLog, { foreignKey: 'auditLogId', as: 'auditLog' });
      }
    }
  }

  RoyaltyRecord.init({
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    subjectId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    auditLogId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    clientAppId: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    isCommercial: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    idempotencyKey: {
      type: DataTypes.STRING,
      allowNull: true,
      unique: true,
    },
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
    },
    currency: {
      type: DataTypes.STRING(3),
      allowNull: false,
    },
    status: {
      type: DataTypes.ENUM('pending', 'paid', 'rejected'),
      allowNull: false,
      defaultValue: 'pending',
      validate: {
        isIn: [['pending', 'paid', 'rejected']],
      },
    },
    usageType: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: 'voice_commercial_synthesis',
    },
    rateFormula: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    paidAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    settledAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    settledBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    settlementHash: {
      type: DataTypes.STRING,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'RoyaltyRecord',
    tableName: 'RoyaltyRecords',
    timestamps: true,
  });

  return RoyaltyRecord;
};
