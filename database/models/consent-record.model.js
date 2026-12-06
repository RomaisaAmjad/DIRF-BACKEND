'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class ConsentRecord extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      ConsentRecord.belongsTo(models.IdentitySubject, { foreignKey: 'subjectId' });
      ConsentRecord.belongsTo(models.ClientApplication, { foreignKey: 'requestingAppId' });
    }
  }
  ConsentRecord.init({
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    subjectId: { type: DataTypes.UUID, allowNull: false },
    // requestingAppId is optional for user-driven consent (nullable)
    requestingAppId: { type: DataTypes.UUID, allowNull: true },
    // --- Permission flags (individual boolean toggles) ---
    allowVoiceVerification: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    allowAiTraining: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    allowCommercialUse: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    // --- Status: 'granted' | 'revoked' | 'expired', default 'revoked' ---
    status: {
      type: DataTypes.ENUM('granted', 'revoked', 'expired'),
      allowNull: false,
      defaultValue: 'revoked',
    },
    grantedAt: { type: DataTypes.DATE, allowNull: true },
    expiresAt: { type: DataTypes.DATE, allowNull: true },
    revokedAt: { type: DataTypes.DATE, allowNull: true },
    jwtJti: { type: DataTypes.STRING, unique: true, allowNull: true },
    jwtToken: { type: DataTypes.TEXT, allowNull: true },
    consentVersion: { type: DataTypes.INTEGER, defaultValue: 1 },
    metadata: { type: DataTypes.JSONB, defaultValue: {} },
  }, {
    sequelize,
    modelName: 'ConsentRecord',
    hooks: {
      afterCreate: async (record, options) => record.logDataAccess('INSERT', options),
      afterUpdate: async (record, options) => record.logDataAccess('UPDATE', options),
      afterDestroy: async (record, options) => record.logDataAccess('DELETE', options),
    },
  });
  ConsentRecord.prototype.logDataAccess = async function (operation, options) {
    try {
      const { DataAccessLog } = sequelize.models;
      const values = {
        tableName: 'ConsentRecords', recordId: this.id, operation,
        actorType: options.actorType || null, actorId: options.actorId || null,
        clientAppId: options.clientAppId || null, ipAddress: options.ipAddress || null,
      };
      if (operation !== 'DELETE') values.newData = this.toJSON();
      if (operation !== 'INSERT') values.oldData = this._previousDataValues;
      await DataAccessLog.create(
        values,
        options && options.transaction ? { transaction: options.transaction } : {}
      );
    } catch (error) {
      console.error('Failed to write consent data access log:', error.message);
    }
  };
  return ConsentRecord;
};