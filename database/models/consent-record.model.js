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
    requestingAppId: { type: DataTypes.UUID, allowNull: false },
    scope: { type: DataTypes.ENUM('voice_clone', 'face_clone', 'behavioral_model', 'training_use', 'commercial_use', 'export'), allowNull: false },
    status: { type: DataTypes.ENUM('pending', 'granted', 'denied', 'revoked', 'expired'), defaultValue: 'pending' },
    grantedAt: DataTypes.DATE,
    expiresAt: DataTypes.DATE,
    revokedAt: DataTypes.DATE,
    jwtJti: { type: DataTypes.STRING, unique: true, allowNull: true },
    jwtToken: DataTypes.TEXT,
    consentVersion: { type: DataTypes.INTEGER, defaultValue: 1 },
    metadata: { type: DataTypes.JSONB, defaultValue: {} }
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
      await DataAccessLog.create(values);
    } catch (error) {
      console.error('Failed to write consent data access log:', error.message);
    }
  };
  return ConsentRecord;
};