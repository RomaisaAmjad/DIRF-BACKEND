'use strict';
const {
  Model
} = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class SourceOwnershipTag extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      SourceOwnershipTag.belongsTo(models.IdentitySubject, { foreignKey: 'subjectId' });
      SourceOwnershipTag.belongsTo(models.User, { foreignKey: 'ownerId' });
      SourceOwnershipTag.belongsTo(models.ConsentRecord, { foreignKey: 'consentRecordId' });
      SourceOwnershipTag.belongsTo(models.SourceOwnershipTag, {
        as: 'parentTag',
        foreignKey: 'parentTagId',
      });
      SourceOwnershipTag.hasMany(models.SourceOwnershipTag, {
        as: 'derivedTags',
        foreignKey: 'parentTagId',
      });
    }
  }

  SourceOwnershipTag.init({
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    subjectId: { type: DataTypes.UUID, allowNull: false },
    ownerId: { type: DataTypes.UUID, allowNull: false },
    ownerDisplayName: { type: DataTypes.STRING, allowNull: false },
    ownerOrg: { type: DataTypes.STRING, allowNull: true },
    sourceType: {
      type: DataTypes.ENUM('original_capture', 'derived', 'licensed', 'synthetic'),
      allowNull: false,
    },
    contentHash: { type: DataTypes.STRING, allowNull: false },
    parentTagId: { type: DataTypes.UUID, allowNull: true },
    consentRecordId: { type: DataTypes.UUID, allowNull: true },
    capturedAt: { type: DataTypes.DATE, allowNull: false },
    redactedFields: { type: DataTypes.JSONB, allowNull: true },
    status: {
      type: DataTypes.ENUM('active', 'redacted', 'superseded'),
      allowNull: false,
      defaultValue: 'active',
    },
  }, {
    sequelize,
    modelName: 'SourceOwnershipTag',
  });

  return SourceOwnershipTag;
};
