const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const db = require('../database/models');
const { evaluateTrainingAuthorization } = require('../utils/training-authorization.util');

async function check() {
  await db.sequelize.authenticate();
  const consents = await db.ConsentRecord.findAll({
    include: [{ model: db.IdentitySubject }],
    order: [['createdAt', 'DESC']],
  });
  console.log(`Total consents found: ${consents.length}`);
  consents.forEach(c => {
    const subject = c.IdentitySubject;
    const evalResult = evaluateTrainingAuthorization(c, subject);
    console.log({
      consentId: c.id,
      subjectId: c.subjectId,
      externalRef: subject?.externalRef,
      displayName: subject?.displayName,
      dataCapturedAt: subject?.dataCapturedAt,
      status: c.status,
      allowAiTraining: c.allowAiTraining,
      grantedAt: c.grantedAt,
      expiresAt: c.expiresAt,
      revokedAt: c.revokedAt,
      evalResult,
    });
  });
  process.exit(0);
}

check().catch(err => {
  console.error(err);
  process.exit(1);
});
