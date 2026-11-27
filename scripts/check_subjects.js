const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const db = require('../database/models');
const { evaluateTrainingAuthorization } = require('../utils/training-authorization.util');

async function check() {
  await db.sequelize.authenticate();
  console.log('Connected to DB');

  const subjects = await db.IdentitySubject.findAll({
    include: [{ model: db.ConsentRecord }],
    order: [['createdAt', 'ASC']],
  });

  console.log(`Total subjects found: ${subjects.length}`);

  const results = subjects.map(s => {
    const latestConsent = s.ConsentRecords && s.ConsentRecords.length > 0
      ? s.ConsentRecords.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0]
      : null;

    const evalResult = evaluateTrainingAuthorization(latestConsent, s);
    return {
      id: s.id,
      displayName: s.displayName,
      externalRef: s.externalRef,
      dataCapturedAt: s.dataCapturedAt,
      consentCount: s.ConsentRecords ? s.ConsentRecords.length : 0,
      consentStatus: latestConsent?.status || 'NO_RECORD',
      allowAiTraining: latestConsent?.allowAiTraining,
      expiresAt: latestConsent?.expiresAt,
      evaluation: evalResult,
    };
  });

  console.log(JSON.stringify(results, null, 2));
  process.exit(0);
}

check().catch(err => {
  console.error(err);
  process.exit(1);
});
