const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const http = require('http');
const db = require('../database/models');
const { evaluateTrainingAuthorization } = require('../utils/training-authorization.util');

const tests = [
  { name: 'AUTHORIZED',          uuid: '5bba0819-1346-4fa8-981c-5642a876cebf' },
  { name: 'CONSENT_MISSING',     uuid: 'f963bce4-a382-4df2-8a82-dfd68b29e7cc' },
  { name: 'CONSENT_NOT_GRANTED', uuid: '417a8c74-4685-4ce8-ae08-3702da1efb78' },
  { name: 'CONSENT_EXPIRED',     uuid: '226276ee-dc11-431f-964c-4727177f7328' },
  { name: 'DATA_STALE',          uuid: '4adc37e9-af2b-44c7-8226-d9fe7c3ac3e6' },
];

function postRequest(uuid) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ subjectId: uuid });
    const req = http.request({
      hostname: '127.0.0.1',
      port: 5000,
      path: '/api/training/authorize',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'key-1787789651067',
        'x-api-secret': 'verification-secret',
        'Content-Length': Buffer.byteLength(body),
      },
      timeout: 10000,
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.write(body);
    req.end();
  });
}

async function run() {
  // Also do a direct DB evaluation for comparison
  await db.sequelize.authenticate();

  console.log('=== Direct DB Evaluation ===');
  for (const t of tests) {
    const subject = await db.IdentitySubject.findByPk(t.uuid);
    const consent = await db.ConsentRecord.findOne({
      where: { subjectId: t.uuid },
      order: [['createdAt', 'DESC']],
    });
    const result = evaluateTrainingAuthorization(consent, subject);
    console.log(`${t.name}: ${result.allowed ? 'AUTHORIZED' : result.reason}`);
  }

  console.log('\n=== Live API Tests (POST /api/training/authorize) ===');
  for (const t of tests) {
    try {
      const resp = await postRequest(t.uuid);
      console.log(`${t.name} (${t.uuid}): HTTP ${resp.status} -> ${resp.body}`);
    } catch (err) {
      console.log(`${t.name} (${t.uuid}): ERROR -> ${err.message}`);
    }
  }

  process.exit(0);
}

run().catch(err => { console.error(err); process.exit(1); });
