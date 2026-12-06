'use strict';

const fs = require('fs');
const path = require('path');
const Sequelize = require('sequelize');
const process = require('process');
const basename = path.basename(__filename);
const db = {};
const env = process.env.NODE_ENV || 'development';
const config = require(__dirname + '/../../config/config.js')[env];

let sequelize;
if (process.env.USE_SQLITE === 'true' || config.dialect === 'sqlite') {
  sequelize = new Sequelize({
    dialect: 'sqlite',
    storage: config.storage || process.env.SQLITE_STORAGE || 'dev.sqlite',
    logging: false,
  });
} else if (config.use_env_variable) {
  const envVarName = config.use_env_variable;
  const rawUrl = process.env[envVarName];

  if (!rawUrl || typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new Error(
      `Database Configuration Error: Environment variable '${envVarName}' is required for environment '${env}', but it is not defined or is empty.`
    );
  }

  let dbUrl = rawUrl.trim();
  // Strip duplicate variable assignment prefix if accidentally present (e.g., DATABASE_URL=postgresql://...)
  if (dbUrl.startsWith(`${envVarName}=`)) {
    dbUrl = dbUrl.substring(`${envVarName}=`.length).trim();
  }

  // Validate protocol
  if (!dbUrl.includes('://') && !dbUrl.startsWith('sqlite:')) {
    throw new Error(
      `Database Configuration Error: Invalid database URL in '${envVarName}'. Expected a valid connection URI starting with a protocol (e.g. postgresql://... or sqlite:...).`
    );
  }

  sequelize = new Sequelize(dbUrl, config);
} else if (config.database || process.env.DB_NAME) {
  sequelize = new Sequelize(
    process.env.DB_NAME || config.database,
    process.env.DB_USER || config.username,
    process.env.DB_PASS || config.password,
    {
      host: process.env.DB_HOST || config.host || '127.0.0.1',
      port: process.env.DB_PORT || config.port || 5432,
      dialect: process.env.DB_DIALECT || config.dialect || 'postgres',
      dialectOptions: config.dialectOptions,
      logging: config.logging || false,
    }
  );
} else {
  throw new Error(
    `Database Configuration Error: No database configuration found for environment '${env}'. Please define DATABASE_URL or DB_NAME/DB_USER/DB_HOST in .env.`
  );
}

fs
  .readdirSync(__dirname)
  .filter(file => {
    return (
      file.indexOf('.') !== 0 &&
      file !== basename &&
      file.slice(-3) === '.js' &&
      file.indexOf('.test.js') === -1
    );
  })
  .forEach(file => {
    const model = require(path.join(__dirname, file))(sequelize, Sequelize.DataTypes);
    db[model.name] = model;
  });

Object.keys(db).forEach(modelName => {
  if (db[modelName].associate) {
    db[modelName].associate(db);
  }
});

// Additive Module 6 associations so Module 1 models stay untouched.
if (db.DeletionRequest) {
  if (db.IdentitySubject && typeof db.IdentitySubject.hasMany === 'function') {
    db.IdentitySubject.hasMany(db.DeletionRequest, {
      foreignKey: 'subjectId',
      as: 'deletionRequests',
    });
  }
  if (db.User && typeof db.User.hasMany === 'function') {
    db.User.hasMany(db.DeletionRequest, {
      foreignKey: 'userId',
      as: 'deletionRequests',
    });
  }
}

db.sequelize = sequelize;
db.Sequelize = Sequelize;

module.exports = db;
