'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class TextStyleProfile extends Model {
    static associate(models) {
      if (models.IdentitySubject) {
        TextStyleProfile.belongsTo(models.IdentitySubject, { foreignKey: 'subjectId' });
      }
    }
  }

  TextStyleProfile.init({
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    subjectId: {
      type: DataTypes.UUID,
      allowNull: false,
      unique: true,
    },
    profile: {
      type: DataTypes.JSONB,
      allowNull: false,
    },
    sampleText: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
  }, {
    sequelize,
    modelName: 'TextStyleProfile',
    tableName: 'TextStyleProfiles',
  });

  return TextStyleProfile;
};

