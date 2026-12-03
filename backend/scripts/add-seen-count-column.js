/**
 * Add seenCount to ai_recognition_logs on the configured DB
 * (gens_new_production via .env DB_DATABASE). Non-destructive.
 *
 *   node scripts/add-seen-count-column.js
 */
require("dotenv").config();
const sequelize = require("../app/connection/connection");

async function run() {
  try {
    await sequelize.authenticate();
    console.log("DB connected:", process.env.DB_DATABASE);

    await sequelize.query(`
      ALTER TABLE ai_recognition_logs
      ADD COLUMN IF NOT EXISTS "seenCount" INTEGER NOT NULL DEFAULT 1;
    `);

    const [rows] = await sequelize.query(`
      SELECT column_name, data_type, column_default
      FROM information_schema.columns
      WHERE table_name = 'ai_recognition_logs' AND column_name = 'seenCount';
    `);
    console.log("seenCount column:", rows);
    console.log("Done");
    process.exit(0);
  } catch (err) {
    console.error("Failed:", err);
    process.exit(1);
  }
}

run();
