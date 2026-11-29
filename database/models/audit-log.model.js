'use strict';
const { Model } = require('sequelize');
const { computeEntryHash } = require('../../utils/hash-chain.util');

module.exports = (sequelize, DataTypes) => {
  class AuditLog extends Model {
    static associate(models) {
      // Associations can be defined here if needed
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
    hash: DataTypes.STRING,
  }, {
    sequelize,
    modelName: 'AuditLog',
    hooks: {
      beforeCreate: async (auditLog, options) => {
        const previousLog = await AuditLog.findOne({
          order: [['id', 'DESC']],
          transaction: options.transaction,
          lock: options.transaction ? options.transaction.LOCK.UPDATE : undefined,
        });

        const previousHash = previousLog ? previousLog.hash : '0'.repeat(64);
        auditLog.previousHash = previousHash;
        auditLog.hash = computeEntryHash({
          action: auditLog.action,
          entityType: auditLog.entityType,
          entityId: auditLog.entityId,
          actorType: auditLog.actorType,
          actorId: auditLog.actorId,
          details: auditLog.details,
          previousHash: previousHash,
        });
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
