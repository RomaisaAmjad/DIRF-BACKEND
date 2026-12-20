'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class AssetRightsPolicy extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      AssetRightsPolicy.belongsTo(models.IdentitySubject, { foreignKey: 'subjectId' });
    }
  }
  AssetRightsPolicy.init({
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    subjectId: { type: DataTypes.UUID, allowNull: false },
    // --- Permission flags (individual boolean toggles) ---
    allowResale: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    allowTransfer: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    allowCommercialUse: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    royaltyRequired: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    // --- Status: 'active' | 'revoked', default 'active' ---
    status: {
      type: DataTypes.ENUM('active', 'revoked'),
      allowNull: false,
      defaultValue: 'active',
    },
    effectiveAt: { type: DataTypes.DATE, allowNull: true },
    revokedAt: { type: DataTypes.DATE, allowNull: true },
    policyVersion: { type: DataTypes.INTEGER, defaultValue: 1 },
    notes: { type: DataTypes.TEXT, allowNull: true },
    metadata: { type: DataTypes.JSONB, defaultValue: {} },
  }, {
    sequelize,
    modelName: 'AssetRightsPolicy',
    hooks: {
      afterCreate: async (record, options) => record.logDataAccess('INSERT', options),
      afterUpdate: async (record, options) => record.logDataAccess('UPDATE', options),
      afterDestroy: async (record, options) => record.logDataAccess('DELETE', options),
    },
  });
  AssetRightsPolicy.prototype.logDataAccess = async function (operation, options) {
    try {
      const { DataAccessLog } = sequelize.models;
      const values = {
        tableName: 'AssetRightsPolicies', recordId: this.id, operation,
        actorType: options.actorType || null, actorId: options.actorId || null,
        clientAppId: options.clientAppId || null, ipAddress: options.ipAddress || null,
      };
      if (operation !== 'DELETE') values.newData = this.toJSON();
      if (operation !== 'INSERT') values.oldData = this._previousDataValues;
      await DataAccessLog.create(values);
    } catch (error) {
      console.error('Failed to write asset rights policy data access log:', error.message);
    }
  };
  return AssetRightsPolicy;
};
