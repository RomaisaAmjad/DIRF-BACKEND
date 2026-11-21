function loadDevelopmentConfig(databaseUrl) {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl;
  jest.resetModules();

  try {
    return require('../config/config').development;
  } finally {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    jest.resetModules();
  }
}

describe('development database configuration', () => {
  test('uses PostgreSQL when DATABASE_URL is set', () => {
    const config = loadDevelopmentConfig('postgresql://user:pass@localhost/database');

    expect(config).toMatchObject({
      use_env_variable: 'DATABASE_URL',
      dialect: 'postgres',
      dialectOptions: { ssl: { require: true, rejectUnauthorized: false } },
    });
  });

  test('uses local SQLite when DATABASE_URL is empty', () => {
    const config = loadDevelopmentConfig('');

    expect(config).toMatchObject({
      dialect: 'sqlite',
      storage: 'dev.sqlite',
    });
  });
});
