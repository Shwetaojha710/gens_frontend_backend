/**
 * Add bottomPaddingMm to document_templates (Document Template "Bottom space").
 * Non-destructive; the model also runs this on startup.
 *
 *   node scripts/add-template-bottom-padding-column.js
 */
require("dotenv").config();
const sequelize = require("../app/connection/connection");

async function run() {
  try {
    await sequelize.authenticate();
    console.log("DB connected:", process.env.DB_DATABASE);
    await sequelize.query(
      'ALTER TABLE document_templates ADD COLUMN IF NOT EXISTS "bottomPaddingMm" INTEGER NULL;'
    );
    const [rows] = await sequelize.query(`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_name = 'document_templates' AND column_name = 'bottomPaddingMm';
    `);
    console.log("bottomPaddingMm column:", rows);
    process.exit(0);
  } catch (err) {
    console.error("Failed:", err);
    process.exit(1);
  }
}

run();
