/**
 * Periodic runner for AI Agent follow-ups.
 *
 * Off by default. Two opt-in levels must both be on before any message is sent:
 *   1. Server:  AI_AGENT_FOLLOWUP_SCHEDULER=true            (env, restart required)
 *   2. Tenant:  ai_agent_settings.meta.followUpSchedulerEnabled = true   (set in AI Agent → Configuration)
 *
 * Messages are only sent during IST send hours (09:00 – 19:59) so customers are not messaged late at night.
 * Actual delivery safety (no double-send, attempt cap, DNC, 24h window) lives in aiAgentFollowups.js.
 */
const AiAgentSettings = require("../models/ai_agent_settings");
const followups = require("./aiAgentFollowups");
const moment = require("moment-timezone");

const TZ = "Asia/Kolkata";
const DEFAULT_INTERVAL_MS = 5 * 60 * 1000;
const SEND_START_HOUR = 9; // inclusive, IST
const SEND_END_HOUR = 20; // exclusive, IST
const MAX_LEADS_PER_TENANT_PER_TICK = 50;

function isEnabledGlobally() {
  return String(process.env.AI_AGENT_FOLLOWUP_SCHEDULER || "").trim().toLowerCase() === "true";
}

/** True when the given moment (default: now) falls inside IST send hours. */
function isSendWindowOpen(now = new Date()) {
  const hour = moment(now).tz(TZ).hour();
  return hour >= SEND_START_HOUR && hour < SEND_END_HOUR;
}

/** Only tenants whose settings explicitly opt in (boolean true). */
function selectOptedInTenantIds(settingsRows) {
  return (settingsRows || [])
    .filter((row) => row?.meta?.followUpSchedulerEnabled === true)
    .map((row) => row.tenantId);
}

/**
 * One scheduler pass. Safe to call manually or from the interval.
 * Returns a summary; never throws (errors are logged per tenant).
 */
async function runFollowUpTick({ now = new Date() } = {}) {
  if (!isSendWindowOpen(now)) {
    return { skipped: true, reason: "outside_send_window", tenants: 0, sent: 0, failed: 0 };
  }

  const settingsRows = await AiAgentSettings.findAll({ attributes: ["tenantId", "meta"] });
  const tenantIds = selectOptedInTenantIds(settingsRows);
  const summary = { skipped: false, tenants: tenantIds.length, sent: 0, failed: 0 };

  for (const tenantId of tenantIds) {
    try {
      const r = await followups.runDueFollowUps({ tenantId, limit: MAX_LEADS_PER_TENANT_PER_TICK });
      summary.sent += r.sent;
      summary.failed += r.results.filter((x) => x.error).length;
    } catch (e) {
      summary.failed += 1;
      console.error("aiAgentFollowupScheduler: tenant run failed", tenantId, e?.message || e);
    }
  }
  return summary;
}

let timer = null;
let running = false;

/**
 * Start the interval if enabled. Returns the timer, or null when disabled.
 * Overlapping ticks are prevented in-process; cross-process duplicates are prevented by the DB claim.
 */
function startFollowUpScheduler({ intervalMs = DEFAULT_INTERVAL_MS } = {}) {
  if (!isEnabledGlobally()) {
    console.log("AI agent follow-up scheduler: disabled (set AI_AGENT_FOLLOWUP_SCHEDULER=true to enable)");
    return null;
  }
  if (timer) return timer;

  const ms = Number(process.env.AI_AGENT_FOLLOWUP_INTERVAL_MS) || intervalMs;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const r = await runFollowUpTick();
      if (r.sent || r.failed) {
        console.log(`AI agent follow-up scheduler: tenants=${r.tenants} sent=${r.sent} failed=${r.failed}`);
      }
    } catch (e) {
      console.error("AI agent follow-up scheduler tick failed:", e?.message || e);
    } finally {
      running = false;
    }
  }, ms);

  console.log(`AI agent follow-up scheduler: enabled, every ${Math.round(ms / 1000)}s (IST ${SEND_START_HOUR}:00–${SEND_END_HOUR}:00)`);
  return timer;
}

module.exports = {
  startFollowUpScheduler,
  runFollowUpTick,
  isSendWindowOpen,
  selectOptedInTenantIds,
  isEnabledGlobally,
};
