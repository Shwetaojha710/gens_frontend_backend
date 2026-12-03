/**
 * Create (or update) an AI Agent lead and schedule a WhatsApp follow-up at an IST time.
 * The follow-up is then sent by run-demo-followups.js once that time has passed.
 *
 * Usage:
 *   node scripts/schedule-lead-followup.js --phone=9027560067 --name="Varun" --company="Quaere" --email=varun@gmail.com --at="2026-12-03 16:00" --dry-run
 *   node scripts/schedule-lead-followup.js --phone=9027560067 --name="Varun" --company="Quaere" --email=varun@gmail.com --at="2026-12-03 16:00"
 *
 * Options:
 *   --phone=      required, Indian 10-digit or with country code
 *   --at=         required, IST time "YYYY-MM-DD HH:mm"
 *   --name=, --company=, --email=, --note=   optional
 *   --tenantCode= optional, defaults to AI_AGENT_PUBLIC_TENANT_CODE or "quaeretech"
 *   --dry-run     print the plan only, write nothing
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const { Op } = require("sequelize");
const moment = require("moment-timezone");
const { sequelize } = require("../app/models");
const Tenant = require("../app/models/tenant");
const AiAgentLead = require("../app/models/ai_agent_leads");
const { normalizeWhatsAppTo } = require("../app/helper/whatsappCloud");

const TZ = "Asia/Kolkata";
const PROTECTED_STATUSES = ["won", "demo_scheduled"];

function parseArgs(argv) {
  const out = { dryRun: false };
  for (const a of argv.slice(2)) {
    if (a === "--dry-run" || a === "--dryRun") {
      out.dryRun = true;
      continue;
    }
    const eq = a.indexOf("=");
    if (a.startsWith("--") && eq > 2) out[a.slice(2, eq)] = a.slice(eq + 1).trim();
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.phone) throw new Error("--phone is required");
  if (!args.at) throw new Error('--at is required, e.g. --at="2026-12-03 16:00" (IST)');

  const at = moment.tz(args.at, ["YYYY-MM-DD HH:mm", "YYYY-MM-DD HH:mm:ss"], TZ);
  if (!at.isValid()) throw new Error(`Invalid --at value: ${args.at}`);

  const phone = normalizeWhatsAppTo(args.phone);
  if (!phone) throw new Error("Invalid --phone value");

  const code = String(args.tenantCode || process.env.AI_AGENT_PUBLIC_TENANT_CODE || "quaeretech").trim();

  await sequelize.authenticate();

  const tenant = await Tenant.findOne({
    where: { companyCode: { [Op.iLike]: code }, status: "active" },
  });
  if (!tenant) throw new Error(`Active tenant not found for code: ${code}`);

  const existing = await AiAgentLead.findOne({ where: { tenantId: tenant.id, phone } });
  if (existing && PROTECTED_STATUSES.includes(existing.leadStatus)) {
    throw new Error(
      `Lead already "${existing.leadStatus}". Not changing it to nurturing. Edit it manually if needed.`
    );
  }

  const followUpIso = at.toISOString();
  const fields = {
    waId: phone,
    phone,
    fullName: args.name || existing?.fullName || null,
    companyName: args.company || existing?.companyName || null,
    email: args.email || existing?.email || null,
    leadStatus: "nurturing",
  };
  const meta = {
    ...(existing?.meta || {}),
    salesDisposition: "not_ready",
    followUpAt: followUpIso,
    followUpNote: args.note || "Scheduled follow-up (manual)",
    followUpSentAt: null,
    doNotContact: false,
    scheduledVia: "schedule-lead-followup",
  };

  const plan = {
    tenant: { id: tenant.id, companyCode: tenant.companyCode },
    action: existing ? "update" : "create",
    leadId: existing?.id || null,
    phone,
    name: fields.fullName,
    company: fields.companyName,
    email: fields.email,
    leadStatus: "nurturing",
    followUpAtIST: `${at.format("dddd, D MMM YYYY, h:mm A")} IST`,
    followUpAtUTC: followUpIso,
  };

  if (args.dryRun) {
    console.log(JSON.stringify({ ok: true, dryRun: true, plan }, null, 2));
    await sequelize.close();
    return;
  }

  let lead = existing;
  if (existing) {
    await existing.update({ ...fields, meta });
  } else {
    lead = await AiAgentLead.create({
      tenantId: tenant.id,
      ...fields,
      leadSource: "manual_outreach",
      meta,
    });
  }

  console.log(JSON.stringify({ ok: true, dryRun: false, plan: { ...plan, leadId: lead.id } }, null, 2));
  await sequelize.close();
}

main().catch(async (e) => {
  console.error("schedule-lead-followup failed:", e?.message || e);
  try {
    await sequelize.close();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
