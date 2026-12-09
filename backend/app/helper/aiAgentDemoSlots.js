/**
 * Demo slot calendar for WhatsApp AI Agent.
 * Office: Mon–Sat 09:00–18:30 IST; hourly starts 09:00–17:00;
 * min 60 minutes between booked starts (tenant-scoped).
 */
const moment = require("moment-timezone");
const { Op } = require("sequelize");
const sequelize = require("../connection/connection");
const AiAgentDemoSlot = require("../models/ai_agent_demo_slots");

const TZ = "Asia/Kolkata";
const SLOT_MINUTES = 60;
const MIN_GAP_MINUTES = 60;
/** Last bookable start hour (17:00 → ends 18:00, within 18:30 close). */
const FIRST_START_HOUR = 9;
const LAST_START_HOUR = 17;

function officeDayMoment(dateYmd) {
  return moment.tz(String(dateYmd).slice(0, 10), "YYYY-MM-DD", TZ);
}

function isWorkingDay(m) {
  // Sunday = 0
  return m.day() !== 0;
}

function formatSlotLabel(m) {
  return m.clone().tz(TZ).format("h:mm A") + " IST";
}

function formatSlotLong(m) {
  return m.clone().tz(TZ).format("dddd, D MMM YYYY, h:mm A") + " IST";
}

/**
 * Parse user/LLM datetime into a moment in IST.
 * Accepts ISO, "YYYY-MM-DD HH:mm", "YYYY-MM-DDThh:mm", or date+time parts.
 */
function parseScheduledAt(input, fallbackDateYmd = null) {
  if (!input) return null;
  const raw = String(input).trim();
  if (!raw) return null;

  let m = moment.tz(raw, moment.ISO_8601, true, TZ);
  if (!m.isValid()) {
    m = moment.tz(raw, ["YYYY-MM-DD HH:mm", "YYYY-MM-DD H:mm", "YYYY-MM-DDTHH:mm", "DD/MM/YYYY HH:mm", "D/M/YYYY H:mm A", "YYYY-MM-DD h:mm A"], true, TZ);
  }
  if (!m.isValid() && fallbackDateYmd) {
    const timeOnly = raw.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (timeOnly) {
      let h = parseInt(timeOnly[1], 10);
      const min = timeOnly[2] ? parseInt(timeOnly[2], 10) : 0;
      const ap = (timeOnly[3] || "").toLowerCase();
      if (ap === "pm" && h < 12) h += 12;
      if (ap === "am" && h === 12) h = 0;
      m = officeDayMoment(fallbackDateYmd).hour(h).minute(min).second(0).millisecond(0);
    }
  }
  if (!m || !m.isValid()) return null;
  return m.tz(TZ).second(0).millisecond(0);
}

function todayYmd() {
  return moment().tz(TZ).format("YYYY-MM-DD");
}

/** Reject LLM hallucinations like 2023-10-05 — only today or future IST dates. */
function isBookableDateYmd(dateYmd) {
  if (!dateYmd || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateYmd))) return false;
  const day = officeDayMoment(dateYmd);
  if (!day.isValid()) return false;
  const today = moment().tz(TZ).startOf("day");
  return day.isSameOrAfter(today, "day");
}

const MONTH_NAME_TO_NUM = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

/**
 * Parse a calendar date from customer text (IST). Returns YYYY-MM-DD even if past.
 * Handles: aaj/today, kal/tomorrow, parso, DD-MM-YYYY, YYYY-MM-DD, "4 Dec 2026", "December 4 2026".
 */
function parseDemoDateCandidateFromText(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return null;
  const now = moment().tz(TZ);

  if (/\b(aaj|aj|today|ajj)\b/i.test(t) || /\baaj\s*ka\b/i.test(t)) {
    return now.format("YYYY-MM-DD");
  }
  if (/\b(kal|tomorrow|tmlw)\b/i.test(t)) {
    return now.clone().add(1, "day").format("YYYY-MM-DD");
  }
  if (/\b(parso|day\s*after\s*tomorrow)\b/i.test(t)) {
    return now.clone().add(2, "day").format("YYYY-MM-DD");
  }

  // DD-MM-YYYY or DD/MM/YYYY (Indian style) — prefer over US MM/DD
  const dmy = t.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\b/);
  if (dmy) {
    return `${dmy[3]}-${String(dmy[2]).padStart(2, "0")}-${String(dmy[1]).padStart(2, "0")}`;
  }
  const iso = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }

  // "4 Dec 2026" / "4th December, 2026"
  const dMonY = t.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s*(\d{4})\b/i
  );
  if (dMonY) {
    const month = MONTH_NAME_TO_NUM[dMonY[2].toLowerCase()];
    if (month) {
      return `${dMonY[3]}-${String(month).padStart(2, "0")}-${String(dMonY[1]).padStart(2, "0")}`;
    }
  }
  // "December 4, 2026" / "Dec 4th 2026"
  const monDY = t.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?\s*,?\s*(\d{4})\b/i
  );
  if (monDY) {
    const month = MONTH_NAME_TO_NUM[monDY[1].toLowerCase()];
    if (month) {
      return `${monDY[3]}-${String(month).padStart(2, "0")}-${String(monDY[2]).padStart(2, "0")}`;
    }
  }
  return null;
}

/** Bookable date only (today or future IST). Past dates → null. */
function resolveDemoDateFromText(text) {
  const ymd = parseDemoDateCandidateFromText(text);
  if (!ymd || !isBookableDateYmd(ymd)) return null;
  return ymd;
}

/** If the customer named a calendar date that is already over, return that YYYY-MM-DD. */
function getPastDemoDateFromText(text) {
  const ymd = parseDemoDateCandidateFromText(text);
  if (ymd && !isBookableDateYmd(ymd)) return ymd;
  return null;
}

/** Past date from LLM payload (date / dateYmd / datetime prefix). */
function getPastDemoDateFromPayload(payload = {}) {
  const fromPayload =
    payload.date ||
    payload.dateYmd ||
    (payload.datetime && String(payload.datetime).slice(0, 10));
  if (!fromPayload) return null;
  const ymd = String(fromPayload).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ymd) && !isBookableDateYmd(ymd)) return ymd;
  return null;
}

function pastDateRejectMessage(dateYmd, language = "en") {
  const nice = friendlyDateLabel(dateYmd);
  const todayNice = friendlyDateLabel(todayYmd());
  if (language === "hi") {
    return `${nice} nikal chuki hai (aaj ${todayNice} hai). Demo ke liye aaj, kal, ya koi future weekday date batayein.`;
  }
  return `${nice} has already passed (today is ${todayNice}). Please choose today, tomorrow, or another future weekday for the demo.`;
}

/**
 * Authoritative date for listing/booking.
 * Priority: customer text (aaj/kal/…) → valid future payload date → conversation context.
 * Never accepts past LLM hallucination dates.
 */
function resolveDateYmd(payload = {}, conversation = null, inboundText = null) {
  const fromText = resolveDemoDateFromText(inboundText);
  if (fromText) return fromText;

  const fromPayload =
    payload.date ||
    payload.dateYmd ||
    (payload.datetime && String(payload.datetime).slice(0, 10));
  if (fromPayload && isBookableDateYmd(String(fromPayload).slice(0, 10))) {
    return String(fromPayload).slice(0, 10);
  }

  const ctx = conversation?.context?.demoPreferredDate;
  if (ctx && isBookableDateYmd(String(ctx).slice(0, 10))) {
    return String(ctx).slice(0, 10);
  }
  return null;
}

function wantsDemoScheduling(text) {
  const t = String(text || "").toLowerCase();
  // Explicit booking / slot language only — not product Q&A
  return (
    /\b(demo\s*(book|schedule|shedule)?|schedule\s*demo|shedule\s*(book|demo)?|book\s*(a\s*)?(demo|slot|appointment)|available\s*slots?|time\s*slot)\b/i.test(
      t
    ) ||
    // Hinglish: "slot book kar do", "10 baje book kar dena", reschedule
    /\b(slot\s*book|book\s*kar\s*(do|dena|lo|dijiye)|time\s*book|reschedule|na\s*karke|ki\s*jagah)\b/i.test(t) ||
    /\b(aaj|kal|parso|today|tomorrow)\s*(ka|ki|ke)?\s*(demo|schedule|shedule|slot|book)/i.test(t) ||
    /\b(demo|schedule|shedule|slot).{0,20}\b(aaj|kal|today|tomorrow|\d{1,2}[\/\-]\d{1,2})/i.test(t) ||
    /\b(book|schedule|shedule)\b.{0,15}\b(aaj|kal|today|tomorrow)\b/i.test(t)
  );
}

/** Product / feature info questions — must NOT enter demo booking loop. */
function isProductInfoQuery(text) {
  const t = String(text || "").toLowerCase();
  if (wantsDemoScheduling(t)) return false;
  return (
    /\b(tell me about|what is|what's|about|feature|features|module|modules|ats|hrms|payroll|attendance|gens|product|kaise|kya hai|kya kya)\b/i.test(
      t
    ) || /gens\s*(mein|me|mai)|feature|module|ats/i.test(t)
  );
}

/**
 * True when conversation is mid demo-booking (asked for date, listed slots, etc.).
 * Used so bare "tomorrow"/"kal"/"3pm" continue the flow instead of going silent.
 */
function isInDemoBookingFlow(conversation, history = []) {
  const ctx = conversation?.context || {};
  if (ctx.demoPreferredDate || ctx.lastDemoSlotsAt) return true;

  const currentIntent = String(conversation?.currentIntent || "").toUpperCase();
  if (currentIntent === "DEMO_REQUEST") return true;

  const last = ctx.lastDecision;
  if (last) {
    if (String(last.intent || "").toUpperCase() === "DEMO_REQUEST") return true;
    const actions = Array.isArray(last.actions) ? last.actions : [];
    if (
      actions.some((a) =>
        ["LIST_DEMO_SLOTS", "BOOK_DEMO_SLOT", "SCHEDULE_DEMO"].includes(String(a))
      )
    ) {
      return true;
    }
  }

  const msgs = Array.isArray(history) ? history : [];
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const m = msgs[i];
    if (m?.direction !== "outbound") continue;
    const body = String(m.body || "");
    if (
      /\b(which date|kaunsi date|kab ka|aaj,\s*kal|today,\s*tomorrow|prefer\?|chahiye\?|available (times|slots)|pick (a |an )?time|kaunsa (time|slot))\b/i.test(
        body
      )
    ) {
      return true;
    }
    break;
  }
  return false;
}

/**
 * Extract HH:mm (24h) from customer text for booking.
 * Prefers the last time when rescheduling ("10 baje na karke 11 baje").
 */
function extractDemoTimeHm(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return null;
  const matches = [
    ...t.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|baje|baze)\b/gi),
  ];
  if (!matches.length) return null;
  const m = matches[matches.length - 1];
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (Number.isNaN(h) || h > 23 || Number.isNaN(min) || min > 59) return null;
  const ap = String(m[3] || "")
    .toLowerCase()
    .replace(/\./g, "");
  if (ap === "pm" && h < 12) h += 12;
  if (ap === "am" && h === 12) h = 0;
  // "1–7 baje" without am/pm in office-demo context → treat as afternoon (13–19)
  if ((ap === "baje" || ap === "baze") && h >= 1 && h <= 7) h += 12;
  if (h < FIRST_START_HOUR || h > LAST_START_HOUR) return null;
  return {
    hour: h,
    minute: min,
    hhmm: `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`,
  };
}

/**
 * Time pick after slots were offered.
 * Short messages: any clear time. Longer messages: time + book/slot/reschedule language
 * (so "10:00 baje book kar do + email + company" still counts).
 */
function looksLikeDemoTimePick(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return false;
  if (/^(morning|afternoon|evening|subah|dopahar|shaam)\b/i.test(t) && t.length <= 40) {
    return true;
  }
  if (!extractDemoTimeHm(t)) return false;
  if (t.length <= 48) return true;
  return /\b(book|slot|demo|schedule|shedule|kar\s*do|kar\s*dena|reschedule|badal|jagah|na\s*karke|time)\b/i.test(
    t
  );
}

/** "10 ki jagah 11" / "na karke 11 baje" style reschedule asks. */
function isDemoRescheduleRequest(text) {
  const t = String(text || "").toLowerCase();
  return (
    /\b(na\s*karke|ki\s*jagah|ke\s*bajaye|instead\s+of|change\s+(to|kar)|reschedule|badal\s*kar|time\s*change)\b/i.test(
      t
    ) && Boolean(extractDemoTimeHm(t))
  );
}

/** LLM claimed a booking was done — used to strip hallucinations when engine did not book. */
function replyClaimsDemoBooked(text) {
  return /\b(book\s*kar\s*diya|book\s*kar\s*di|book\s*ho\s*gaya|has been booked|is confirmed for|demo\s+confirm|confirm\s*ho\s*gaya|booked\s+for|book\s*karne\s*ke\s*liye\s*hai)\b/i.test(
    String(text || "")
  );
}

/**
 * Continue demo booking on bare date/time replies ("tomorrow", "kal", "3pm")
 * only when already in the demo flow — never on cold product Q&A.
 */
function isDemoFlowContinuation(text, conversation, history = []) {
  if (!isInDemoBookingFlow(conversation, history)) return false;
  if (isProductInfoQuery(text) && !looksLikeDemoTimePick(text) && !wantsDemoScheduling(text)) {
    return false;
  }
  if (wantsDemoScheduling(text)) return true;
  if (resolveDemoDateFromText(text)) return true;
  if (looksLikeDemoTimePick(text)) return true;
  if (isDemoRescheduleRequest(text)) return true;
  return false;
}

async function loadBookedStarts(tenantId, rangeStart, rangeEnd) {
  const rows = await AiAgentDemoSlot.findAll({
    where: {
      tenantId,
      status: "booked",
      scheduledAt: {
        [Op.gte]: rangeStart.toDate(),
        [Op.lte]: rangeEnd.toDate(),
      },
    },
    attributes: ["id", "scheduledAt"],
    raw: true,
  });
  return rows.map((r) => moment(r.scheduledAt).tz(TZ));
}

function conflictsWith(candidate, bookedMoments) {
  const c = candidate.valueOf();
  const gapMs = MIN_GAP_MINUTES * 60 * 1000;
  return bookedMoments.some((b) => Math.abs(b.valueOf() - c) < gapMs);
}

/**
 * List available hourly slots for a calendar date (IST).
 */
async function listAvailableSlots({ tenantId, dateYmd }) {
  const day = officeDayMoment(dateYmd);
  if (!day.isValid()) {
    return { ok: false, reason: "invalid_date", dateYmd, slots: [], labels: [] };
  }
  // Past calendar days: do not pretend "no free slots" — say the date is over.
  if (!isBookableDateYmd(dateYmd)) {
    return {
      ok: false,
      reason: "date_in_past",
      dateYmd,
      slots: [],
      labels: [],
      message: pastDateRejectMessage(dateYmd, "en"),
    };
  }
  if (!isWorkingDay(day)) {
    return {
      ok: true,
      reason: "sunday_closed",
      dateYmd,
      slots: [],
      labels: [],
      message: "We are closed on Sundays. Please choose Monday–Saturday.",
    };
  }

  const dayStart = day.clone().startOf("day");
  const dayEnd = day.clone().endOf("day");
  const booked = await loadBookedStarts(
    tenantId,
    dayStart.clone().subtract(MIN_GAP_MINUTES, "minutes"),
    dayEnd.clone().add(MIN_GAP_MINUTES, "minutes")
  );

  const now = moment().tz(TZ);
  const slots = [];
  for (let h = FIRST_START_HOUR; h <= LAST_START_HOUR; h++) {
    const start = day.clone().hour(h).minute(0).second(0).millisecond(0);
    if (start.isSameOrBefore(now)) continue;
    if (conflictsWith(start, booked)) continue;
    slots.push({
      datetime: start.toISOString(),
      local: start.format("YYYY-MM-DD HH:mm"),
      label: formatSlotLabel(start),
      labelLong: formatSlotLong(start),
    });
  }

  return {
    ok: true,
    reason: slots.length ? null : "no_slots",
    dateYmd,
    slots,
    labels: slots.map((s) => s.label),
    message:
      slots.length === 0
        ? `No free demo slots on ${dateYmd}. Please try another weekday.`
        : `Available demo slots on ${dateYmd} (IST): ${slots.map((s) => s.label).join(", ")}`,
  };
}

/** Non-DB grid checks for a candidate start (IST). */
function validateSlotGrid(scheduledAt) {
  const start = moment(scheduledAt).tz(TZ);
  if (!start.isValid()) return { ok: false, reason: "invalid_datetime" };
  if (!isWorkingDay(start)) return { ok: false, reason: "sunday_closed" };
  if (start.hour() < FIRST_START_HOUR || start.hour() > LAST_START_HOUR || start.minute() !== 0) {
    return { ok: false, reason: "outside_grid" };
  }
  if (start.isSameOrBefore(moment().tz(TZ))) {
    return { ok: false, reason: "in_past" };
  }
  return { ok: true, start };
}

async function isSlotAvailable({ tenantId, scheduledAt }) {
  const grid = validateSlotGrid(scheduledAt);
  if (!grid.ok) return { ok: false, reason: grid.reason };
  const start = grid.start;

  const windowStart = start.clone().subtract(MIN_GAP_MINUTES, "minutes");
  const windowEnd = start.clone().add(MIN_GAP_MINUTES, "minutes");
  const booked = await loadBookedStarts(tenantId, windowStart, windowEnd);
  if (conflictsWith(start, booked)) {
    return { ok: false, reason: "conflict" };
  }
  return { ok: true, scheduledAt: start.toDate(), labelLong: formatSlotLong(start) };
}

/**
 * Cancel all currently booked demos for this customer (same leadId and/or waId).
 * Used on reschedule so only one active booking remains. Never touches other customers.
 */
async function cancelBookedDemosForCustomer({
  tenantId,
  leadId = null,
  waId = null,
  transaction = null,
  reason = "rescheduled",
}) {
  if (!leadId && !waId) return [];

  const or = [];
  if (leadId) or.push({ leadId });
  if (waId) or.push({ waId });

  const existing = await AiAgentDemoSlot.findAll({
    where: {
      tenantId,
      status: "booked",
      [Op.or]: or,
    },
    transaction,
    lock: transaction ? transaction.LOCK.UPDATE : undefined,
  });

  const cancelled = [];
  const cancelledAt = new Date().toISOString();
  for (const row of existing) {
    await row.update(
      {
        status: "cancelled",
        meta: {
          ...(row.meta || {}),
          cancelledAt,
          cancelReason: reason,
        },
      },
      { transaction }
    );
    cancelled.push({
      id: row.id,
      scheduledAt: row.scheduledAt,
      labelLong: formatSlotLong(moment(row.scheduledAt).tz(TZ)),
    });
  }
  return cancelled;
}

/**
 * Book a slot with re-check inside a transaction.
 * If this customer already has a booked demo, those rows are cancelled first (reschedule).
 * First-time booking behaviour is unchanged when there is nothing to cancel.
 */
async function bookDemoSlot({
  tenantId,
  lead = null,
  conversation = null,
  scheduledAt,
  meta = {},
  createdBy = null,
}) {
  const grid = validateSlotGrid(scheduledAt);
  if (!grid.ok) {
    return { ok: false, reason: grid.reason };
  }
  const start = grid.start;
  const leadId = lead?.id || null;
  const waId = lead?.waId || conversation?.waId || null;

  return sequelize.transaction(async (t) => {
    // Reschedule: drop this customer's previous booked slots before conflict check,
    // so they never block themselves and CRM does not keep two active demos.
    const cancelledPrevious = await cancelBookedDemosForCustomer({
      tenantId,
      leadId,
      waId,
      transaction: t,
      reason: "rescheduled",
    });

    const windowStart = start.clone().subtract(MIN_GAP_MINUTES, "minutes");
    const windowEnd = start.clone().add(MIN_GAP_MINUTES, "minutes");
    // Conflict if another booked start is strictly within 60 minutes (11:00 OK after 10:00)
    const clash = await AiAgentDemoSlot.findOne({
      where: {
        tenantId,
        status: "booked",
        scheduledAt: {
          [Op.gt]: windowStart.toDate(),
          [Op.lt]: windowEnd.toDate(),
        },
      },
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (clash) {
      return { ok: false, reason: "conflict" };
    }

    const row = await AiAgentDemoSlot.create(
      {
        tenantId,
        leadId,
        conversationId: conversation?.id || null,
        waId,
        scheduledAt: start.toDate(),
        durationMinutes: SLOT_MINUTES,
        status: "booked",
        customerName: lead?.fullName || conversation?.customerName || null,
        phone: lead?.phone || conversation?.customerPhone || null,
        email: lead?.email || null,
        companyName: lead?.companyName || null,
        timezone: TZ,
        meta: {
          source: "whatsapp_agent",
          rescheduled: cancelledPrevious.length > 0,
          replacedSlotIds: cancelledPrevious.map((c) => c.id),
          ...meta,
        },
        createdBy,
      },
      { transaction: t }
    );

    return {
      ok: true,
      slot: row,
      labelLong: formatSlotLong(start),
      local: start.format("YYYY-MM-DD HH:mm"),
      scheduledAt: start.toDate(),
      rescheduled: cancelledPrevious.length > 0,
      cancelledPrevious,
    };
  });
}

function friendlyDateLabel(dateYmd) {
  const m = officeDayMoment(dateYmd);
  if (!m.isValid()) return dateYmd;
  const today = todayYmd();
  const tomorrow = moment().tz(TZ).add(1, "day").format("YYYY-MM-DD");
  const long = m.format("dddd, D MMM YYYY");
  if (dateYmd === today) return `today (${long})`;
  if (dateYmd === tomorrow) return `tomorrow (${long})`;
  return long;
}

function formatSlotsForReply(listResult, language = "en") {
  if (!listResult) return "";
  const ymd = listResult.dateYmd;
  const nice = friendlyDateLabel(ymd);
  const hi = language === "hi";

  if (listResult.reason === "sunday_closed") {
    return hi
      ? `${nice} Sunday hai — hum closed hain. Monday–Saturday me se koi date bataiye.`
      : `${nice} is Sunday — we are closed. Please choose a Monday–Saturday date.`;
  }
  if (listResult.reason === "date_in_past") {
    return pastDateRejectMessage(ymd, language);
  }
  if (!listResult.slots?.length) {
    return hi
      ? `${nice} ke liye koi free demo slot nahi bacha. Kripya dusri weekday date batayein.`
      : `No free demo slots left for ${nice}. Please try another weekday.`;
  }
  const times = listResult.slots.map((s) => s.label).join(", ");
  return hi
    ? `${nice} ke available demo slots (IST): ${times}.\nKaunsa time book karun?`
    : `Available demo slots for ${nice} (IST): ${times}.\nWhich time should I book?`;
}

/** Remove invented times / wrong dates from LLM reply before injecting engine slots. */
function stripSlotHallucinations(text) {
  return String(text || "")
    .replace(/No free demo slots[^\n]*/gi, "")
    .replace(/available (demo )?slots?[^\n]*/gi, "")
    .replace(/aaj ke liye available[^\n]*/gi, "")
    .replace(/\d{1,2}:\d{2}\s*(AM|PM)(\s*(IST)?)?/gi, "")
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, "")
    .replace(/[,\s]+aur[,\s]+/gi, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

module.exports = {
  TZ,
  SLOT_MINUTES,
  MIN_GAP_MINUTES,
  FIRST_START_HOUR,
  LAST_START_HOUR,
  officeDayMoment,
  isWorkingDay,
  formatSlotLabel,
  formatSlotLong,
  parseScheduledAt,
  todayYmd,
  isBookableDateYmd,
  parseDemoDateCandidateFromText,
  resolveDemoDateFromText,
  getPastDemoDateFromText,
  getPastDemoDateFromPayload,
  pastDateRejectMessage,
  resolveDateYmd,
  wantsDemoScheduling,
  isProductInfoQuery,
  isInDemoBookingFlow,
  extractDemoTimeHm,
  looksLikeDemoTimePick,
  isDemoRescheduleRequest,
  replyClaimsDemoBooked,
  isDemoFlowContinuation,
  listAvailableSlots,
  isSlotAvailable,
  validateSlotGrid,
  cancelBookedDemosForCustomer,
  bookDemoSlot,
  friendlyDateLabel,
  formatSlotsForReply,
  stripSlotHallucinations,
};
