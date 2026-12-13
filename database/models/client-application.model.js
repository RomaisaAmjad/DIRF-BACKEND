'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class ClientApplication extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      // ClientApplication associations are defined by referencing models from consumers.
    }
  }
  ClientApplication.init({
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    appKey: { type: DataTypes.STRING, allowNull: false, unique: true },
    name: { type: DataTypes.STRING, allowNull: false },
    apiKey: { type: DataTypes.STRING, allowNull: false, unique: true },
    apiSecretHash: { type: DataTypes.STRING, allowNull: true },
    isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
    commercialUseEnabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  }, {
    sequelize,
    modelName: 'ClientApplication',
    hooks: {
      beforeCreate: async (application) => {
        if (application.apiSecretHash) {
          const { hashPassword } = require('../../utils/hash-password.util');
          application.apiSecretHash = await hashPassword(application.apiSecretHash);
        }
      },
    },
  });
  return ClientApplication;
};