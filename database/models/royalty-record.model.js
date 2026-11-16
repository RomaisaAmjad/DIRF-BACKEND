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
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0.00,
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
      defaultValue: 'standard_commercial_rate',
    },
  }, {
    sequelize,
    modelName: 'RoyaltyRecord',
    tableName: 'RoyaltyRecords',
    timestamps: true,
  });

  return RoyaltyRecord;
};
