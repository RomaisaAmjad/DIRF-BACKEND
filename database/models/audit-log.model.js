'use strict';
const crypto = require('crypto');
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class AuditLog extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      // define association here
    }
  }
  AuditLog.init({
    action: DataTypes.STRING,
    actorId: DataTypes.STRING,
    details: DataTypes.JSONB,
    entityType: DataTypes.STRING,
    entityId: DataTypes.UUID,
    actorType: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: 'system',
    },
    previousHash: DataTypes.STRING,
    hash: DataTypes.STRING
  }, {
    sequelize,
    modelName: 'AuditLog',
    hooks: {
      beforeCreate: async (auditLog, options) => {
        const previousLog = await AuditLog.findOne({
          order: [['id', 'DESC']],
          transaction: options.transaction,
        });
        const previousHash = previousLog ? previousLog.hash : '0'.repeat(64);
        const details = JSON.stringify(auditLog.details);
        const payload = previousHash
          + auditLog.action
          + auditLog.entityType
          + auditLog.entityId
          + auditLog.actorType
          + auditLog.actorId
          + details;

        auditLog.previousHash = previousHash;
        auditLog.hash = crypto.createHash('sha256').update(payload).digest('hex');
      },
      beforeUpdate: () => {
        throw new Error('AuditLog is append-only');
      },
      beforeDestroy: () => {
        throw new Error('AuditLog is append-only');
      },
      beforeBulkUpdate: () => {
        throw new Error('AuditLog is append-only');
      },
      beforeBulkDestroy: () => {
        throw new Error('AuditLog is append-only');
      },
    },
  });
  return AuditLog;
};