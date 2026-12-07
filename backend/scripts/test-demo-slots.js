/**
 * Demo slot calendar checks: Sunday closed, gap rule, book conflict.
 *
 * Usage:
 *   node scripts/test-demo-slots.js
 */
require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });
const moment = require("moment-timezone");
const { Op } = require("sequelize");
const {
  TZ,
  listAvailableSlots,
  bookDemoSlot,
  isSlotAvailable,
  parseScheduledAt,
  resolveDemoDateFromText,
  parseDemoDateCandidateFromText,
  getPastDemoDateFromText,
  getPastDemoDateFromPayload,
  pastDateRejectMessage,
  isBookableDateYmd,
  resolveDateYmd,
  todayYmd,
  formatSlotsForReply,
  stripSlotHallucinations,
  wantsDemoScheduling,
  isDemoFlowContinuation,
  isInDemoBookingFlow,
} = require("../app/helper/aiAgentDemoSlots");
const AiAgentDemoSlot = require("../app/models/ai_agent_demo_slots");

const TENANT = "00000000-0000-4000-8000-000000000099";

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

(async () => {
  await AiAgentDemoSlot.sync({ alter: false });

  // Clean prior test rows
  await AiAgentDemoSlot.destroy({
    where: { tenantId: TENANT, waId: "test_demo_slots" },
  });

  // Relative date resolution
  assert(resolveDemoDateFromText("thik hai shedule book karo aaj ka") === todayYmd(), "aaj → today");
  assert(resolveDemoDateFromText("kal demo chahiye") === moment().tz(TZ).add(1, "day").format("YYYY-MM-DD"), "kal");
  assert(
    resolveDateYmd({ date: "2023-10-05" }, null, "aaj ka schedule") === todayYmd(),
    "inbound aaj wins over LLM 2023 date"
  );
  assert(resolveDateYmd({ date: "2023-10-05" }, null, null) === null, "reject past LLM date");

  // Past calendar date must never be bookable (regression: agent agreed to 4 Dec when today was 7 Dec)
  const pastYmd = moment().tz(TZ).subtract(3, "days").format("YYYY-MM-DD");
  assert(isBookableDateYmd(pastYmd) === false, "past ymd not bookable");
  assert(resolveDemoDateFromText(`${pastYmd} ka demo`) === null, "past ISO text → null");
  assert(getPastDemoDateFromText(`${pastYmd} ka demo`) === pastYmd, "past ISO text detected");
  const pastDmy = moment().tz(TZ).subtract(3, "days").format("DD-MM-YYYY");
  assert(getPastDemoDateFromText(`${pastDmy} ka demo schedule`) !== null, "past DD-MM-YYYY detected");
  assert(
    parseDemoDateCandidateFromText("4 Dec 2026") === "2026-12-04" ||
      parseDemoDateCandidateFromText("4 December 2026") === "2026-12-04",
    "month-name day-first parse"
  );
  assert(parseDemoDateCandidateFromText("December 4, 2026") === "2026-12-04", "month-name month-first parse");
  if (!isBookableDateYmd("2026-12-04")) {
    assert(getPastDemoDateFromText("4 Dec 2026 ka demo") === "2026-12-04", "4 Dec 2026 marked past when today is later");
  }
  assert(getPastDemoDateFromPayload({ date: pastYmd }) === pastYmd, "past payload date");
  assert(getPastDemoDateFromPayload({ datetime: `${pastYmd} 15:00` }) === pastYmd, "past payload datetime");
  const pastMsg = pastDateRejectMessage(pastYmd, "en");
  assert(/already passed/i.test(pastMsg), "past reject message");

  const stripped = stripSlotHallucinations(
    "Ajay, slots: 3:00 PM, 4:00 PM\n\nNo free demo slots on 2023-10-05. Please try another weekday."
  );
  assert(!/2023-10-05/.test(stripped) && !/3:00 PM/.test(stripped), "strip hallucinations");

  // Bare "tomorrow" must continue demo only when already in booking flow
  assert(wantsDemoScheduling("tomorrow") === false, "bare tomorrow is not explicit demo ask");
  assert(wantsDemoScheduling("kal") === false, "bare kal is not explicit demo ask");
  assert(
    isDemoFlowContinuation("tomorrow", { context: {} }, []) === false,
    "cold tomorrow must not enter demo"
  );
  const afterDateAsk = {
    context: {
      lastDecision: { intent: "DEMO_REQUEST", actions: ["SCHEDULE_DEMO"] },
    },
    currentIntent: "DEMO_REQUEST",
  };
  assert(isInDemoBookingFlow(afterDateAsk, []) === true, "DEMO_REQUEST is in flow");
  assert(
    isDemoFlowContinuation("tomorrow", afterDateAsk, []) === true,
    "tomorrow after date ask continues demo"
  );
  assert(
    isDemoFlowContinuation("kal", afterDateAsk, []) === true,
    "kal after date ask continues demo"
  );
  assert(
    isDemoFlowContinuation(
      "tomorrow",
      { context: {} },
      [
        {
          direction: "outbound",
          body: "Sure — let's book a demo. Which date do you prefer? (today, tomorrow, or a date like 25-11-2026)",
        },
      ]
    ) === true,
    "tomorrow after which-date outbound continues demo"
  );
  assert(
    isDemoFlowContinuation("3pm", { context: { demoPreferredDate: todayYmd() } }, []) === true,
    "time pick with preferred date continues demo"
  );

  const pastList = await listAvailableSlots({ tenantId: TENANT, dateYmd: pastYmd });
  assert(pastList.slots.length === 0, "past day has no slots");
  assert(pastList.reason === "date_in_past", "past day reason date_in_past");
  assert(/already passed/i.test(formatSlotsForReply(pastList, "en")), "past list reply");

  const sunday = moment().tz(TZ).day(0);
  if (sunday.isBefore(moment().tz(TZ), "day")) sunday.add(7, "days");
  const sunYmd = sunday.format("YYYY-MM-DD");
  const sunList = await listAvailableSlots({ tenantId: TENANT, dateYmd: sunYmd });
  assert(sunList.slots.length === 0, "Sunday should have no slots");
  assert(sunList.reason === "sunday_closed", "Sunday reason");

  // Next weekday (Mon–Sat)
  let day = moment().tz(TZ).add(1, "day").startOf("day");
  while (day.day() === 0) day.add(1, "day");
  const ymd = day.format("YYYY-MM-DD");

  const before = await listAvailableSlots({ tenantId: TENANT, dateYmd: ymd });
  assert(before.ok, "list ok");
  assert(before.slots.length > 0, "weekday should have slots");
  console.log("Sample slots:", before.labels.slice(0, 5).join(", "));

  const ten = parseScheduledAt(`${ymd} 10:00`);
  const book10 = await bookDemoSlot({
    tenantId: TENANT,
    scheduledAt: ten,
    conversation: { id: null, waId: "test_demo_slots", customerPhone: "919999999999" },
    lead: {
      id: null,
      waId: "test_demo_slots",
      fullName: "Slot Test",
      phone: "919999999999",
    },
    meta: { test: true },
  });
  // leadId null may fail FK? model allows null. Good.
  assert(book10.ok, `10:00 book should succeed: ${book10.reason}`);
  // Patch waId on created row for cleanup
  if (book10.slot) {
    await book10.slot.update({ waId: "test_demo_slots" });
  }

  const tenThirty = await isSlotAvailable({
    tenantId: TENANT,
    scheduledAt: parseScheduledAt(`${ymd} 10:30`),
  });
  assert(!tenThirty.ok && tenThirty.reason === "outside_grid", "10:30 not on hourly grid");

  const tenConflict = await isSlotAvailable({
    tenantId: TENANT,
    scheduledAt: parseScheduledAt(`${ymd} 10:00`),
  });
  assert(!tenConflict.ok && tenConflict.reason === "conflict", "same 10:00 should conflict");

  // Force a near-conflict by checking 10:00 booked then 11:00 free
  const eleven = await isSlotAvailable({
    tenantId: TENANT,
    scheduledAt: parseScheduledAt(`${ymd} 11:00`),
  });
  assert(eleven.ok, "11:00 should be free after 10:00 (exactly 60 min gap)");

  const book11 = await bookDemoSlot({
    tenantId: TENANT,
    scheduledAt: parseScheduledAt(`${ymd} 11:00`),
    meta: { test: true },
    conversation: { waId: "test_demo_slots" },
    lead: { waId: "test_demo_slots", fullName: "Slot Test 2", phone: "919999999999" },
  });
  assert(book11.ok, `11:00 book should succeed: ${book11.reason}`);
  if (book11.slot) await book11.slot.update({ waId: "test_demo_slots" });

  const after = await listAvailableSlots({ tenantId: TENANT, dateYmd: ymd });
  assert(
    !after.slots.some((s) => s.local.endsWith("10:00") || s.local.endsWith("11:00")),
    "booked 10:00 and 11:00 should disappear from available list"
  );

  // Cleanup
  await AiAgentDemoSlot.destroy({
    where: { tenantId: TENANT, waId: { [Op.eq]: "test_demo_slots" } },
  });
  // Also destroy by meta.test if waId missed
  await AiAgentDemoSlot.destroy({
    where: {
      tenantId: TENANT,
      meta: { test: true },
    },
  }).catch(() => {});

  console.log("PASS: demo slot Sunday / gap / book checks OK");
  process.exit(0);
})().catch(async (e) => {
  console.error("FAIL:", e.message || e);
  try {
    await AiAgentDemoSlot.destroy({ where: { tenantId: TENANT } });
  } catch (_) {}
  process.exit(1);
});
