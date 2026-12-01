const { Op } = require('sequelize');
const { ConsentRecord, sequelize } = require('../database/models');

async function findClosestVoiceSubject(embedding) {
  if (!Array.isArray(embedding) || embedding.length !== 192) {
    throw new TypeError('Voice embedding must contain 192 values');
  }

  const [rows] = await sequelize.query(
    `SELECT subject."id",
            1 - (subject."voiceEmbedding" <=> CAST(:embedding AS vector)) AS "similarity"
     FROM "IdentitySubjects" AS subject
     WHERE subject."voiceEmbedding" IS NOT NULL
       AND EXISTS (
         SELECT 1
         FROM "ConsentRecords" AS consent
         WHERE consent."subjectId" = subject."id"
           AND consent."status" = 'granted'
           AND consent."allowVoiceVerification" = true
           AND consent."revokedAt" IS NULL
           AND (consent."expiresAt" IS NULL OR consent."expiresAt" > NOW())
       )
     ORDER BY subject."voiceEmbedding" <=> CAST(:embedding AS vector)
     LIMIT 1`,
    { replacements: { embedding: `[${embedding.join(',')}]` } }
  );

  if (!rows[0]) return null;
  return { subjectId: rows[0].id, similarity: Number(rows[0].similarity) };
}

async function hasValidVoiceConsent(subjectId, now = new Date()) {
  const record = await ConsentRecord.findOne({
    where: {
      subjectId,
      status: 'granted',
      allowVoiceVerification: true,
      revokedAt: { [Op.is]: null },
      [Op.or]: [
        { expiresAt: { [Op.is]: null } },
        { expiresAt: { [Op.gt]: now } },
      ],
    },
    order: [['createdAt', 'DESC']],
  });

  return Boolean(record);
}

module.exports = { findClosestVoiceSubject, hasValidVoiceConsent };