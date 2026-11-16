'use strict';
const {
  Model
} = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class IdentitySubject extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      IdentitySubject.belongsTo(models.User, { foreignKey: 'userId' });
      IdentitySubject.hasMany(models.ConsentRecord, { foreignKey: 'subjectId' });
      IdentitySubject.hasMany(models.AssetRightsPolicy, { foreignKey: 'subjectId' });
      // Module 5: Behavioral Memory Log
      IdentitySubject.hasMany(models.BehavioralSnapshot, { foreignKey: 'subjectId', as: 'behavioralSnapshots' });
      IdentitySubject.hasMany(models.DriftHistory, { foreignKey: 'subjectId', as: 'driftHistory' });
      // Module 8: Royalty Records
      if (models.RoyaltyRecord) {
        IdentitySubject.hasMany(models.RoyaltyRecord, { foreignKey: 'subjectId', as: 'royaltyRecords' });
      }
      if (models.TextStyleProfile) {
        IdentitySubject.hasOne(models.TextStyleProfile, { foreignKey: 'subjectId', as: 'textStyleProfile' });
      }
    }
  }

  IdentitySubject.init({
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    externalRef: { type: DataTypes.STRING, allowNull: false, unique: true },
    displayName: { type: DataTypes.STRING, allowNull: true },
    userId: { type: DataTypes.UUID, allowNull: true },
    dataCapturedAt: { type: DataTypes.DATE, allowNull: true },
  }, {
    sequelize,
    modelName: 'IdentitySubject',
  });

  return IdentitySubject;
};
