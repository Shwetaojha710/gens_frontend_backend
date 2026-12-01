/**
 * Backfill seenCount from rawMessage "seen_count=N" on gens_new_production.
 *   node scripts/backfill-seen-count.js
 */
require("dotenv").config();
const sequelize = require("../app/connection/connection");

async function run() {
  try {
    await sequelize.authenticate();
    console.log("DB:", process.env.DB_DATABASE);

    await sequelize.query(`
      ALTER TABLE ai_recognition_logs
      ADD COLUMN IF NOT EXISTS "seenCount" INTEGER NOT NULL DEFAULT 1;
    `);

    const [result] = await sequelize.query(`
      UPDATE ai_recognition_logs
      SET "seenCount" = CAST(
        (regexp_match("rawMessage", 'seen_count\\s*=\\s*(\\d+)', 'i'))[1] AS INTEGER
      )
      WHERE "rawMessage" ~* 'seen_count\\s*=\\s*\\d+'
        AND CAST((regexp_match("rawMessage", 'seen_count\\s*=\\s*(\\d+)', 'i'))[1] AS INTEGER) > "seenCount";
    `);

    console.log("Backfill result:", result);
    const [sample] = await sequelize.query(`
      SELECT id, "seenCount", LEFT("rawMessage", 80) AS msg
      FROM ai_recognition_logs
      WHERE "processingStatus" = 'unknown'
      ORDER BY "recognizedAt" DESC
      LIMIT 5;
    `);
    console.log("Sample:", sample);
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

run();
