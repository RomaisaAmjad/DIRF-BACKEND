'use strict';

require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../database/models');

function getName() {
  const nameArgument = process.argv.find((argument) => argument.startsWith('--name='));
  if (!nameArgument) return 'Aegis Disposable Test App';

  const name = nameArgument.slice('--name='.length).trim();
  if (!name || name.length > 255) {
    throw new Error('The app name must contain between 1 and 255 characters.');
  }
  return name;
}

function getOutputPath() {
  const outputArgument = process.argv.find((argument) => argument.startsWith('--output='));
  if (!outputArgument) {
    throw new Error('Pass --output=<absolute-path-to-credentials.json>.');
  }
  const outputPath = outputArgument.slice('--output='.length).trim();
  if (!path.isAbsolute(outputPath)) {
    throw new Error('The credentials output path must be absolute.');
  }
  return outputPath;
}

async function provision() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The test app provisioning script is disabled in production.');
  }

  const suffix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
  const apiSecret = crypto.randomBytes(32).toString('base64url');
  const outputPath = getOutputPath();
  const application = await db.ClientApplication.create({
    appKey: `test-app-${suffix}`,
    name: getName(),
    apiKey: `test-key-${suffix}`,
    apiSecretHash: apiSecret,
    isActive: true,
    commercialUseEnabled: false,
  });

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify({
    id: application.id,
    name: application.name,
    appKey: application.appKey,
    apiKey: application.apiKey,
    apiSecret,
    commercialUseEnabled: application.commercialUseEnabled,
  }, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });

  console.log('Disposable test client application created.');
  console.log(`Credentials saved to ${outputPath}.`);
  console.log('Delete the credentials file after testing.');
}

provision()
  .catch((error) => {
    console.error(`Test app provisioning failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.sequelize.close();
  });
