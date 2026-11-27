'use strict';
const path = require('path');

// Only load dotenv if DATABASE_URL or DB_NAME not already in process.env
if (!process.env.DATABASE_URL && !process.env.DB_NAME && !process.env.USE_SQLITE) {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
}

const useSqlite = process.env.USE_SQLITE === 'true';

module.exports = {
  development: (useSqlite || !process.env.DATABASE_URL)
    ? {
        dialect: 'sqlite',
        storage: process.env.SQLITE_STORAGE || 'dev.sqlite',
      }
    : {
        use_env_variable: 'DATABASE_URL',
        dialect: process.env.DB_DIALECT || 'postgres',
        dialectOptions: { ssl: { require: true, rejectUnauthorized: false } },
      },
  test: {
    use_env_variable: process.env.DATABASE_URL ? 'DATABASE_URL' : undefined,
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    dialect: process.env.DB_DIALECT || 'postgres',
    dialectOptions: process.env.DATABASE_URL ? { ssl: { require: true, rejectUnauthorized: false } } : undefined,
  },
  production: {
    use_env_variable: process.env.DATABASE_URL ? 'DATABASE_URL' : undefined,
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    dialect: process.env.DB_DIALECT || 'postgres',
    dialectOptions: {
      ssl: { require: true, rejectUnauthorized: false },
    },
  },
};
