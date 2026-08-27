'use strict';
const {
  Model
} = require('sequelize');
module.exports = (sequelize, DataTypes) => {
  class DataAccessLog extends Model {
    /**
     * Helper method for defining associations.
     * This method is not a part of Sequelize lifecycle.
     * The `models/index` file will call this method automatically.
     */
    static associate(models) {
      DataAccessLog.belongsTo(models.ClientApplication, { foreignKey: 'clientAppId' });
    }
  }
  DataAccessLog.init({
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    tableName: { type: DataTypes.STRING, allowNull: false },
    recordId: DataTypes.UUID,
    operation: { type: DataTypes.ENUM('SELECT', 'INSERT', 'UPDATE', 'DELETE'), allowNull: false },
    actorType: DataTypes.STRING,
    actorId: DataTypes.UUID,
    clientAppId: DataTypes.UUID,
    oldData: DataTypes.JSONB,
    newData: DataTypes.JSONB,
    ipAddress: DataTypes.STRING
  }, {
    sequelize,
    modelName: 'DataAccessLog',
  });
  return DataAccessLog;
};