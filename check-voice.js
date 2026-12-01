const db = require('./database/models');
(async () => {
    const [rows] = await db.sequelize.query(
        `SELECT id, "createdAt",
            ("voiceEmbedding" IS NOT NULL) AS has_voice
     FROM "IdentitySubjects"
     ORDER BY "createdAt" DESC LIMIT 5`
    );
    console.log(rows);
    process.exit(0);
})();