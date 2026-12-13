'use strict';

require('dotenv').config();

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const db = require('../database/models');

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

function getEmail() {
  const emailArgument = process.argv.find((argument) => argument.startsWith('--email='));
  const email = emailArgument
    ? emailArgument.slice('--email='.length).trim()
    : `aegis-admin-${Date.now()}@example.test`;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('The admin email is invalid.');
  }
  return email;
}

async function provision() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The test admin provisioning script is disabled in production.');
  }

  const outputPath = getOutputPath();
  const password = crypto.randomBytes(24).toString('base64url');
  const email = getEmail();
  const user = await db.User.create({
    fullName: 'Aegis Disposable Admin',
    email,
    passwordHash: password,
    role: 'admin',
    isActive: true,
  });

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify({
    email,
    password,
    role: user.role,
    id: user.id,
  }, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });

  console.log('Disposable admin created.');
  console.log(`Credentials saved to ${outputPath}.`);
  console.log('Delete the credentials file after testing.');
}

provision()
  .catch((error) => {
    console.error(`Test admin provisioning failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.sequelize.close();
  });
