/**
 * Unit tests for AI Agent follow-ups (plan sections A, C, D, E).
 * No Postgres and no WhatsApp: the DB connection and Meta send functions are stubbed.
 *
 * Run: npm test
 */
const Module = require("module");
const { randomUUID } = require("crypto");
const assert = require("node:assert/strict");
const { describe, test, beforeEach } = require("node:test");
const moment = require("moment-timezone");

// ---------------------------------------------------------------------------
// 1) Stub the Sequelize connection so requiring models never opens a DB socket.
// ---------------------------------------------------------------------------
const connPath = require.resolve("../app/connection/connection");
const fakeSequelize = {
  define(name) {
    class FakeModel {}
    FakeModel.tableName = name;
    FakeModel.sequelize = fakeSequelize;
    FakeModel.getTableName = () => name;
    return FakeModel;
  },
  getQueryInterface() {
    // Mirrors Sequelize v6: quoteTable lives on queryGenerator, not on the queryInterface.
    return { queryGenerator: { quoteTable: (t) => `"${t}"` } };
  },
  query: async () => {
    throw new Error("raw query not stubbed for this test");
  },
};
const cachedConn = new Module(connPath);
cachedConn.filename = connPath;
cachedConn.loaded = true;
cachedConn.exports = fakeSequelize;
require.cache[connPath] = cachedConn;

// ---------------------------------------------------------------------------
// 2) Stub WhatsApp send functions BEFORE loading aiAgentFollowups
//    (it destructures them at require time).
// ---------------------------------------------------------------------------
const wa = require("../app/helper/whatsappCloud");
const waState = { fail: false, error: null, delayMs: 0 };
const sendCalls = { text: [], template: [] };

wa.sendTextMessage = async (args) => {
  sendCalls.text.push(args);
  if (waState.delayMs) await new Promise((r) => setTimeout(r, waState.delayMs));
  if (waState.fail) throw waState.error || new Error("meta down");
  return { messages: [{ id: `wamid.text.${sendCalls.text.length}` }] };
};
wa.sendTemplateMessage = async (args) => {
  sendCalls.template.push(args);
  if (waState.fail) throw waState.error || new Error("meta down");
  return { messages: [{ id: `wamid.tpl.${sendCalls.template.length}` }] };
};

const followups = require("../app/helper/aiAgentFollowups");
const scheduler = require("../app/helper/aiAgentFollowupScheduler");
const { parseFollowUpAt, detectSalesDisposition, isNotReadyIntent, isDeclinedIntent } =
  require("../app/helper/aiAgentDisposition");
const AiAgentLead = require("../app/models/ai_agent_leads");
const AiAgentConversation = require("../app/models/ai_agent_conversations");
const AiAgentMessage = require("../app/models/ai_agent_messages");
const AiAgentSettings = require("../app/models/ai_agent_settings");

const TZ = "Asia/Kolkata";
const T1 = randomUUID();
const T2 = randomUUID();
const HOUR = 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// In-memory fake store
// ---------------------------------------------------------------------------
let leads = [];
let conversations = [];
let messagesCreated = [];
let settingsRow = null;
let settingsRows = [];

function makeConversation(over = {}) {
  const c = {
    id: randomUUID(),
    tenantId: T1,
    waId: "919800000001",
    customerPhone: "919800000001",
    context: {},
    lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR),
    ...over,
  };
  c.update = async (patch) => Object.assign(c, patch);
  conversations.push(c);
  return c;
}

function makeLead(over = {}) {
  const lead = {
    id: randomUUID(),
    tenantId: T1,
    conversationId: null,
    waId: "919800000001",
    phone: "919800000001",
    fullName: "Test Lead",
    leadStatus: "nurturing",
    updatedAt: new Date("2026-01-01T00:00:00Z"),
    meta: {
      salesDisposition: "not_ready",
      followUpAt: new Date(Date.now() - HOUR).toISOString(),
      followUpSentAt: null,
      doNotContact: false,
    },
    ...over,
  };
  lead.update = async (patch) => Object.assign(lead, patch);
  leads.push(lead);
  return lead;
}

function resetStore() {
  leads = [];
  conversations = [];
  messagesCreated = [];
  settingsRow = {
    tenantId: T1,
    whatsappPhoneNumberId: "PN1",
    whatsappAccessTokenEnc: null,
    meta: {},
  };
  settingsRows = [settingsRow];
  process.env.AI_AGENT_WHATSAPP_TOKEN = "test-token";
  waState.fail = false;
  waState.error = null;
  waState.delayMs = 0;
  sendCalls.text = [];
  sendCalls.template = [];
}

// Model stubs
AiAgentLead.findAll = async ({ where = {}, order, offset = 0, limit = 200 }) => {
  void order; // fake always sorts by updatedAt, then id (matches the real order used in code)
  return leads
    .filter((l) => (!where.leadStatus || l.leadStatus === where.leadStatus) && (!where.tenantId || l.tenantId === where.tenantId))
    .sort((a, b) => a.updatedAt - b.updatedAt || a.id.localeCompare(b.id))
    .slice(offset, offset + limit);
};
AiAgentSettings.findOne = async ({ where }) => settingsRows.find((s) => s.tenantId === where.tenantId) || null;
AiAgentSettings.findAll = async () => settingsRows;
AiAgentConversation.findOne = async ({ where }) =>
  conversations.find(
    (c) =>
      c.tenantId === where.tenantId &&
      (where.id === undefined || c.id === where.id) &&
      (where.waId === undefined || c.waId === where.waId)
  ) || null;
AiAgentMessage.create = async (row) => {
  messagesCreated.push(row);
  return row;
};

// Raw SQL stub: simulates the atomic claim / release / mark statements.
// Keys in `replacements` identify which statement is running.
AiAgentLead.sequelize.query = async (sql, { replacements: r }) => {
  const lead = leads.find((l) => l.id === r.leadId);
  if ("expiredBefore" in r) {
    // claim: only if not sent, under attempt cap, and no live claim
    if (!lead) return [];
    const m = lead.meta;
    const attempts = Number(m.followUpAttempts || 0);
    const claimStale = !m.followUpClaimedAt || new Date(m.followUpClaimedAt) < new Date(r.expiredBefore);
    if (m.followUpSentAt == null && attempts < r.maxAttempts && claimStale) {
      lead.meta = { ...m, followUpClaimedAt: r.nowIso };
      return [{ id: lead.id }];
    }
    return [];
  }
  if ("sentAt" in r) {
    // mark sent: drop claim, set sent fields
    const { followUpClaimedAt, ...rest } = lead.meta;
    void followUpClaimedAt;
    lead.meta = { ...rest, followUpSentAt: r.sentAt, lastFollowUpWaMessageId: r.messageId };
    return [];
  }
  // release: drop claim, count attempt (only if not sent)
  if (lead && lead.meta.followUpSentAt == null) {
    const { followUpClaimedAt, ...rest } = lead.meta;
    void followUpClaimedAt;
    lead.meta = { ...rest, followUpAttempts: Number(lead.meta.followUpAttempts || 0) + 1 };
  }
  return [];
};

// Anchor due-selection tests to a fixed clock so they do not drift as the calendar moves.
const FIXED_NOW = new Date();
const agoHours = (h) => new Date(FIXED_NOW.getTime() - h * HOUR).toISOString();

// ---------------------------------------------------------------------------
// A. Time parsing
// ---------------------------------------------------------------------------
describe("A. follow-up time parsing (IST)", () => {
  test("A1 'baad me' with no date → +3 days at 10:00 IST", () => {
    const m = parseFollowUpAt({}, "baad me").tz(TZ);
    assert.equal(m.hour(), 10);
    assert.equal(m.minute(), 0);
    assert.equal(m.format("YYYY-MM-DD"), moment().tz(TZ).add(3, "days").format("YYYY-MM-DD"));
  });

  test("A2 'next week' → +7 days at 10:00 IST", () => {
    const m = parseFollowUpAt({}, "next week baat karna").tz(TZ);
    assert.equal(m.hour(), 10);
    assert.equal(m.format("YYYY-MM-DD"), moment().tz(TZ).add(7, "days").format("YYYY-MM-DD"));
  });

  test("A3 'next month' → +1 month at 10:00 IST", () => {
    const m = parseFollowUpAt({}, "next month").tz(TZ);
    assert.equal(m.hour(), 10);
    assert.equal(m.format("YYYY-MM"), moment().tz(TZ).add(1, "month").format("YYYY-MM"));
  });

  test("A4 'kal call karo' → tomorrow at 10:00 IST", () => {
    const m = parseFollowUpAt({}, "kal call karo").tz(TZ);
    assert.equal(m.hour(), 10);
    assert.equal(m.format("YYYY-MM-DD"), moment().tz(TZ).add(1, "day").format("YYYY-MM-DD"));
  });

  test("A5 payload date only → 10:00 IST on that date", () => {
    const m = parseFollowUpAt({ followUpAt: "2026-12-10" }, "").tz(TZ);
    assert.equal(m.format("YYYY-MM-DD HH:mm"), "2026-12-10 10:00");
  });

  test("A6 payload date + time → exact IST time", () => {
    const m = parseFollowUpAt({ followUpAt: "2026-12-10 15:30" }, "").tz(TZ);
    assert.equal(m.format("YYYY-MM-DD HH:mm"), "2026-12-10 15:30");
  });

  test("A8 garbage input → null (no crash)", () => {
    assert.equal(parseFollowUpAt({ followUpAt: "32-13-2026" }, ""), null);
  });

  test("A7 past payload date is rejected", { todo: "gap: past dates are accepted today; decide product rule" }, () => {
    const m = parseFollowUpAt({ followUpAt: "2020-01-01" }, "");
    assert.equal(m, null);
  });
});

// ---------------------------------------------------------------------------
// B. Disposition classification (kept small; full set is in scripts/test-disposition.js)
// ---------------------------------------------------------------------------
describe("B. disposition classification", () => {
  test("B1 'abhi nahi, baad me' → not_ready", () => {
    assert.equal(detectSalesDisposition("abhi nahi, baad me"), "not_ready");
  });

  test("B2 'not interested, mat bhejo' → declined", () => {
    assert.equal(detectSalesDisposition("not interested, mat bhejo"), "declined");
    assert.ok(isDeclinedIntent("not interested, mat bhejo"));
  });

  test("B3 not_ready + product question in one message → not_ready", () => {
    assert.ok(isNotReadyIntent("baad me batana, aur ye kya feature hai?"));
    assert.equal(detectSalesDisposition("baad me batana, aur ye kya feature hai?"), "not_ready");
  });

  test("B4 pure product question → no disposition", () => {
    assert.equal(detectSalesDisposition("GENS me payroll kaise kaam karta hai?"), null);
  });

  test("B5 demo request with 'kal' → interested, not not_ready", () => {
    assert.equal(detectSalesDisposition("demo book karo, kal"), "interested");
  });
});

// ---------------------------------------------------------------------------
// C. Due selection
// ---------------------------------------------------------------------------
describe("C. findDueFollowUpLeads", () => {
  beforeEach(resetStore);

  test("C1 due, not sent → selected", async () => {
    const lead = makeLead({ meta: { followUpAt: agoHours(1), followUpSentAt: null } });
    const due = await followups.findDueFollowUpLeads({ now: FIXED_NOW });
    assert.deepEqual(due.map((l) => l.id), [lead.id]);
  });

  test("C2 follow-up in the future → not selected", async () => {
    makeLead({ meta: { followUpAt: new Date(FIXED_NOW.getTime() + 2 * 24 * HOUR).toISOString() } });
    assert.equal((await followups.findDueFollowUpLeads({ now: FIXED_NOW })).length, 0);
  });

  test("C3 already sent → not selected", async () => {
    makeLead({ meta: { followUpAt: agoHours(5), followUpSentAt: agoHours(1) } });
    assert.equal((await followups.findDueFollowUpLeads({ now: FIXED_NOW })).length, 0);
  });

  test("C4 lost / doNotContact → not selected", async () => {
    makeLead({ leadStatus: "lost", meta: { followUpAt: agoHours(1) } });
    makeLead({ meta: { followUpAt: agoHours(1), doNotContact: true } });
    assert.equal((await followups.findDueFollowUpLeads({ now: FIXED_NOW })).length, 0);
  });

  test("C5 followUpAt missing → not selected", async () => {
    makeLead({ meta: { followUpSentAt: null } });
    assert.equal((await followups.findDueFollowUpLeads({ now: FIXED_NOW })).length, 0);
  });

  test("C6 followUpAt invalid string → not selected, no crash", async () => {
    makeLead({ meta: { followUpAt: "not-a-date" } });
    assert.equal((await followups.findDueFollowUpLeads({ now: FIXED_NOW })).length, 0);
  });

  test("C7 non-nurturing status → not selected", async () => {
    makeLead({ leadStatus: "qualified", meta: { followUpAt: agoHours(1) } });
    assert.equal((await followups.findDueFollowUpLeads({ now: FIXED_NOW })).length, 0);
  });

  test("C8 due leads hidden behind 60 not-due leads are still found (regression: old limit bug)", async () => {
    for (let i = 0; i < 60; i++) {
      makeLead({
        updatedAt: new Date(`2026-01-01T00:00:${String(i).padStart(2, "0")}Z`),
        meta: { followUpAt: new Date(FIXED_NOW.getTime() + HOUR).toISOString() },
      });
    }
    const dueIds = [];
    for (let i = 0; i < 5; i++) {
      dueIds.push(makeLead({ updatedAt: new Date("2026-06-01T00:00:00Z"), meta: { followUpAt: agoHours(1) } }).id);
    }
    const due = await followups.findDueFollowUpLeads({ now: FIXED_NOW, limit: 50 });
    assert.deepEqual(due.map((l) => l.id).sort(), dueIds.sort());
  });

  test("C8b limit is honoured when more are due", async () => {
    for (let i = 0; i < 300; i++) makeLead({ meta: { followUpAt: agoHours(1) } });
    assert.equal((await followups.findDueFollowUpLeads({ now: FIXED_NOW, limit: 50 })).length, 50);
  });

  test("C9 tenant filter", async () => {
    makeLead({ meta: { followUpAt: agoHours(1) } });
    makeLead({ tenantId: T2, meta: { followUpAt: agoHours(1) } });
    const due = await followups.findDueFollowUpLeads({ tenantId: T2, now: FIXED_NOW });
    assert.equal(due.length, 1);
    assert.equal(due[0].tenantId, T2);
  });

  test("C10 live claim (sending now) → not selected; stale claim → selected", async () => {
    const live = makeLead({ meta: { followUpAt: agoHours(1), followUpClaimedAt: agoHours(0.1) } });
    const stale = makeLead({ meta: { followUpAt: agoHours(1), followUpClaimedAt: agoHours(0.5) } });
    const due = await followups.findDueFollowUpLeads({ now: new Date() });
    assert.deepEqual(due.map((l) => l.id), [stale.id]);
    assert.notEqual(due[0].id, live.id);
  });

  test("C11 attempt cap reached → not selected", async () => {
    makeLead({ meta: { followUpAt: agoHours(1), followUpAttempts: 3 } });
    assert.equal((await followups.findDueFollowUpLeads({ now: FIXED_NOW })).length, 0);
  });
});

// ---------------------------------------------------------------------------
// D. Send logic
// ---------------------------------------------------------------------------
describe("D. send logic", () => {
  beforeEach(resetStore);

  test("D1 success within 24h → text sent, state + message + conversation updated", async () => {
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });

    const r = await followups.runDueFollowUps({ tenantId: T1 });

    assert.equal(r.sent, 1);
    assert.equal(sendCalls.text.length, 1);
    assert.equal(sendCalls.template.length, 0);
    assert.ok(lead.meta.followUpSentAt);
    assert.equal(lead.meta.followUpClaimedAt, undefined);
    assert.equal(lead.meta.lastFollowUpWaMessageId, "wamid.text.1");
    assert.equal(messagesCreated.length, 1);
    assert.equal(messagesCreated[0].meta.autoFollowUp, true);
    assert.ok(conv.context.lastFollowUpSentAt);
  });

  test("D2 Meta error → not marked sent, claim released, attempt counted, retried later", async () => {
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    waState.fail = true;

    const r1 = await followups.runDueFollowUps({ tenantId: T1 });
    assert.equal(r1.sent, 0);
    assert.equal(lead.meta.followUpSentAt, undefined);
    assert.equal(lead.meta.followUpClaimedAt, undefined);
    assert.equal(lead.meta.followUpAttempts, 1);

    // still due → retried on the next run
    const r2 = await followups.runDueFollowUps({ tenantId: T1 });
    assert.equal(r2.dueCount, 1);
    assert.equal(lead.meta.followUpAttempts, 2);
  });

  test("D2b after max attempts the lead stops being retried", async () => {
    makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR) });
    const conv = conversations[0];
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    waState.fail = true;
    for (let i = 0; i < 3; i++) await followups.runDueFollowUps({ tenantId: T1 });
    assert.equal(lead.meta.followUpAttempts, 3);
    const r4 = await followups.runDueFollowUps({ tenantId: T1 });
    assert.equal(r4.dueCount, 0);
    assert.equal(sendCalls.text.length, 3);
  });

  test("D3 already sent → skipped already_sent (direct call)", async () => {
    const lead = makeLead({ meta: { followUpAt: agoHours(1), followUpSentAt: agoHours(0.5) } });
    const r = await followups.sendFollowUpToLead(lead);
    assert.deepEqual(r, { skipped: true, reason: "already_sent", leadId: lead.id });
    assert.equal(sendCalls.text.length, 0);
  });

  test("D4 ten parallel runs → exactly one WhatsApp send (no double-send)", async () => {
    makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR) });
    const conv = conversations[0];
    makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    waState.delayMs = 25; // keep the claim held while other runs race

    const results = await Promise.all(Array.from({ length: 10 }, () => followups.runDueFollowUps({ tenantId: T1 })));

    assert.equal(sendCalls.text.length, 1, "customer must receive exactly one follow-up");
    assert.equal(results.reduce((n, r) => n + r.sent, 0), 1);
    assert.equal(messagesCreated.length, 1);
  });

  test("D6 invalid phone → skipped, no send", async () => {
    const lead = makeLead({ phone: "abc", waId: null, meta: { followUpAt: agoHours(1) } });
    const r = await followups.sendFollowUpToLead(lead);
    assert.equal(r.reason, "invalid_phone");
    assert.equal(sendCalls.text.length, 0);
  });

  test("D7 WhatsApp credentials missing → skipped, no send", async () => {
    settingsRow.whatsappPhoneNumberId = null;
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    const r = await followups.sendFollowUpToLead(lead);
    assert.equal(r.reason, "whatsapp_credentials_missing");
    assert.equal(sendCalls.text.length, 0);
  });

  test("D8 dryRun → no send, no state change, returns plan", async () => {
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    const r = await followups.sendFollowUpToLead(lead, { dryRun: true });
    assert.equal(r.dryRun, true);
    assert.equal(r.mode, "text");
    assert.ok(r.body.includes("Hi Test Lead"));
    assert.equal(sendCalls.text.length, 0);
    assert.equal(lead.meta.followUpClaimedAt, undefined);
    assert.ok(!lead.meta.followUpSentAt);
  });

  test("D9 do-not-contact → skipped, no send", async () => {
    const lead = makeLead({ meta: { followUpAt: agoHours(1), doNotContact: true } });
    const r = await followups.sendFollowUpToLead(lead);
    assert.equal(r.reason, "do_not_contact");
    assert.equal(sendCalls.text.length, 0);
  });

  test("D10 attempt cap → skipped max_attempts (direct call)", async () => {
    const lead = makeLead({ meta: { followUpAt: agoHours(1), followUpAttempts: 3 } });
    const r = await followups.sendFollowUpToLead(lead);
    assert.equal(r.reason, "max_attempts");
  });
});

// ---------------------------------------------------------------------------
// E. 24-hour customer service window
// ---------------------------------------------------------------------------
describe("E. 24h window handling", () => {
  beforeEach(resetStore);

  const TEMPLATE = { name: "gens_followup", language: "en_US" };

  test("E1 last customer message 2h ago → free text", async () => {
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    const r = await followups.sendFollowUpToLead(lead);
    assert.equal(r.mode, "text");
    assert.equal(sendCalls.text.length, 1);
    assert.equal(sendCalls.template.length, 0);
  });

  test("E2 last customer message 23h ago → still free text", async () => {
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 23 * HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    const r = await followups.sendFollowUpToLead(lead);
    assert.equal(r.mode, "text");
  });

  test("E3 last customer message 30h ago + template configured → approved template, not free text", async () => {
    settingsRow.meta = { followUpTemplate: TEMPLATE };
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 30 * HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });

    const r = await followups.sendFollowUpToLead(lead);

    assert.equal(r.sent, true);
    assert.equal(r.mode, "template");
    assert.equal(sendCalls.text.length, 0);
    assert.equal(sendCalls.template.length, 1);
    assert.equal(sendCalls.template[0].templateName, "gens_followup");
    assert.equal(sendCalls.template[0].languageCode, "en_US");
    assert.equal(messagesCreated[0].messageType, "template");
  });

  test("E3b 30h ago + no template configured → skipped, nothing sent, lead not claimed", async () => {
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 30 * HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });

    const r = await followups.sendFollowUpToLead(lead);

    assert.equal(r.reason, "outside_24h_window_no_template");
    assert.equal(sendCalls.text.length + sendCalls.template.length, 0);
    assert.equal(lead.meta.followUpClaimedAt, undefined);
    assert.equal(lead.meta.followUpAttempts, undefined);
  });

  test("E4 no conversation at all (lead added by script) → treated as outside window", async () => {
    const lead = makeLead({ conversationId: null, meta: { followUpAt: agoHours(1) } });
    const r = await followups.sendFollowUpToLead(lead);
    assert.equal(r.reason, "outside_24h_window_no_template");
  });

  test("E5 template send fails → claim released, attempt counted", async () => {
    settingsRow.meta = { followUpTemplate: TEMPLATE };
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 30 * HOUR) });
    const lead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    waState.fail = true;

    const r = await followups.sendFollowUpToLead(lead);

    assert.equal(r.sent, false);
    assert.equal(lead.meta.followUpSentAt, undefined);
    assert.equal(lead.meta.followUpClaimedAt, undefined);
    assert.equal(lead.meta.followUpAttempts, 1);
  });
});

// ---------------------------------------------------------------------------
// F. Scheduler (opt-in, IST send window, tenant isolation)
// ---------------------------------------------------------------------------
describe("F. follow-up scheduler", () => {
  beforeEach(resetStore);

  const IN_WINDOW = new Date("2026-12-04T10:30:00.000Z"); // 16:00 IST
  const T2_OPTED_OUT = randomUUID();

  test("F1 send window is 09:00 inclusive to 20:00 exclusive IST", () => {
    assert.equal(scheduler.isSendWindowOpen(new Date("2026-12-04T03:29:00.000Z")), false); // 08:59
    assert.equal(scheduler.isSendWindowOpen(new Date("2026-12-04T03:30:00.000Z")), true); // 09:00
    assert.equal(scheduler.isSendWindowOpen(new Date("2026-12-04T14:29:00.000Z")), true); // 19:59
    assert.equal(scheduler.isSendWindowOpen(new Date("2026-12-04T14:30:00.000Z")), false); // 20:00
  });

  test("F2 only tenants with boolean true opt-in are selected", () => {
    const ids = scheduler.selectOptedInTenantIds([
      { tenantId: "a", meta: { followUpSchedulerEnabled: true } },
      { tenantId: "b", meta: { followUpSchedulerEnabled: "true" } },
      { tenantId: "c", meta: {} },
      { tenantId: "d" },
    ]);
    assert.deepEqual(ids, ["a"]);
  });

  test("F3 server flag off → scheduler does not start", () => {
    const prev = process.env.AI_AGENT_FOLLOWUP_SCHEDULER;
    delete process.env.AI_AGENT_FOLLOWUP_SCHEDULER;
    try {
      assert.equal(scheduler.startFollowUpScheduler(), null);
    } finally {
      if (prev !== undefined) process.env.AI_AGENT_FOLLOWUP_SCHEDULER = prev;
    }
  });

  test("F4 outside send window → tick sends nothing", async () => {
    settingsRow.meta = { followUpSchedulerEnabled: true };
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR) });
    makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });

    const r = await scheduler.runFollowUpTick({ now: new Date("2026-12-04T14:30:00.000Z") }); // 20:00 IST

    assert.equal(r.skipped, true);
    assert.equal(sendCalls.text.length, 0);
  });

  test("F5 inside window: only opted-in tenant is sent; opted-out tenant untouched", async () => {
    settingsRow.meta = { followUpSchedulerEnabled: true };
    settingsRows.push({ tenantId: T2_OPTED_OUT, whatsappPhoneNumberId: "PN2", whatsappAccessTokenEnc: null, meta: {} });
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR) });
    const onLead = makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });
    const offLead = makeLead({ tenantId: T2_OPTED_OUT, meta: { followUpAt: agoHours(1) } });

    const r = await scheduler.runFollowUpTick({ now: IN_WINDOW });

    assert.equal(r.tenants, 1);
    assert.equal(r.sent, 1);
    assert.ok(onLead.meta.followUpSentAt);
    assert.ok(!offLead.meta.followUpSentAt);
    assert.equal(sendCalls.text.length, 1);
  });

  test("F6 repeated ticks never double-send", async () => {
    settingsRow.meta = { followUpSchedulerEnabled: true };
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 2 * HOUR) });
    makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });

    await scheduler.runFollowUpTick({ now: IN_WINDOW });
    await scheduler.runFollowUpTick({ now: IN_WINDOW });

    assert.equal(sendCalls.text.length, 1);
  });

  test("F7 closed 24h window with no template → tick skips lead, no WhatsApp call", async () => {
    settingsRow.meta = { followUpSchedulerEnabled: true };
    const conv = makeConversation({ lastCustomerMessageAt: new Date(Date.now() - 30 * HOUR) });
    makeLead({ conversationId: conv.id, meta: { followUpAt: agoHours(1) } });

    const r = await scheduler.runFollowUpTick({ now: IN_WINDOW });

    assert.equal(r.sent, 0);
    assert.equal(sendCalls.text.length + sendCalls.template.length, 0);
  });
});
