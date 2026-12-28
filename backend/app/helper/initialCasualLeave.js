const { Op } = require("sequelize");
const moment = require("moment");
const leaveBalance = require("../models/leaveBalance");
const leaveMaster = require("../models/leaveMaster");
const empPersonal = require("../models/empPersonal");
const leaveCreditSetting = require("../models/leaveCreditSetting");

const DEFAULT_LEAVE_CREDIT_SETTINGS = {
  joinCutoffDay: 15,
  zeroCreditAfterDay: 21,
  fullCredit: 1,
  halfCredit: 0.5,
  probationMonthlyCredit: 1,
  probationDays: 90,
  postProbationCredit: 2,
  restoreHalfCredit: true,
};

function isCasualLeave(type) {
  const name = String(type?.leaveName || "").toLowerCase().trim();
  const code = String(type?.leaveCode || "").trim();
  return name === "cl" || name === "casual leave" || name.includes("casual") || code === "001";
}

function toNumber(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeLeaveCreditSettings(row) {
  const src = row || {};
  return {
    joinCutoffDay: Math.min(28, Math.max(2, Math.round(toNumber(src.joinCutoffDay, 15)))),
    zeroCreditAfterDay: Math.min(31, Math.max(1, Math.round(toNumber(src.zeroCreditAfterDay, 21)))),
    fullCredit: toNumber(src.fullCredit, 1),
    halfCredit: toNumber(src.halfCredit, 0.5),
    probationMonthlyCredit: toNumber(src.probationMonthlyCredit, 1),
    probationDays: Math.max(1, Math.round(toNumber(src.probationDays, 90))),
    postProbationCredit: toNumber(src.postProbationCredit, 2),
    restoreHalfCredit: src.restoreHalfCredit !== false && src.restoreHalfCredit !== "false",
  };
}

async function loadLeaveCreditSettings(tenantId, branchId) {
  if (!tenantId) return { ...DEFAULT_LEAVE_CREDIT_SETTINGS };
  try {
    const row = await leaveCreditSetting.findOne({
      where: {
        tenantId,
        ...(branchId ? { branchId } : { branchId: null }),
      },
      raw: true,
    });
    return normalizeLeaveCreditSettings(row);
  } catch (error) {
    console.error("Leave credit settings could not be loaded:", error?.message || error);
    return { ...DEFAULT_LEAVE_CREDIT_SETTINGS };
  }
}

function joiningMonthCredit(joined, settings) {
  if (joined.date() > settings.zeroCreditAfterDay) return 0;
  return joined.date() < settings.joinCutoffDay ? settings.fullCredit : settings.halfCredit;
}

/**
 * Casual Leave credit for one month, using the branch leave-credit setting.
 * Joining month: full credit before the cutoff day, half credit from the cutoff day
 * through the zero-credit day, and 0 after that day. Later months stay unchanged.
 * Until probation ends: probation monthly credit.
 * After probation: post-probation credit. If joining credit was the half credit,
 * that half credit is added once in the month probation ends.
 * Returns null when the joining date or month cannot be read.
 */
function casualLeaveCreditForMonth(joiningDate, year, month, settingsInput) {
  if (!joiningDate || !year || !month) return null;
  const settings = normalizeLeaveCreditSettings(settingsInput || DEFAULT_LEAVE_CREDIT_SETTINGS);
  const joined = moment(joiningDate, ["YYYY-MM-DD", "DD/MM/YYYY", moment.ISO_8601], true);
  const parsed = joined.isValid() ? joined : moment(joiningDate);
  if (!parsed.isValid()) return null;

  const rowMonthStart = moment(
    `${year}-${String(month).padStart(2, "0")}-01`,
    "YYYY-MM-DD",
    true,
  );
  if (!rowMonthStart.isValid()) return null;

  const joinCredit = joiningMonthCredit(parsed, settings);
  if (rowMonthStart.isSame(parsed, "month")) return joinCredit;

  const probationEnd = parsed.clone().startOf("day").add(settings.probationDays, "days");
  const monthEnd = rowMonthStart.clone().endOf("month");
  if (probationEnd.isAfter(monthEnd)) return settings.probationMonthlyCredit;

  let credit = settings.postProbationCredit;
  const receivedHalfCredit = joinCredit === settings.halfCredit && joinCredit !== settings.fullCredit;
  if (
    settings.restoreHalfCredit &&
    receivedHalfCredit &&
    probationEnd.isSame(rowMonthStart, "month")
  ) {
    credit += settings.halfCredit;
  }
  return Number(credit.toFixed(1));
}

/**
 * Give a newly approved or newly added employee Casual Leave for the current month.
 * Credit follows the branch leave-credit setting. Existing CL balances are left unchanged.
 */
async function assignInitialCasualLeave({ employeeId, tenantId, branchId, createdBy, joiningDate }) {
  if (!employeeId || !tenantId) return null;

  const types = await leaveMaster.findAll({
    where: {
      tenantId,
      ...(branchId
        ? { [Op.or]: [{ branchId }, { branchId: null }] }
        : {}),
    },
  });
  const casualTypes = types.filter(isCasualLeave);
  if (!casualTypes.length) return null;

  const branchMatch = casualTypes.find((type) => branchId && String(type.branchId) === String(branchId));
  const leaveType = branchMatch || casualTypes.find((type) => !type.branchId) || casualTypes[0];

  const existing = await leaveBalance.findOne({
    where: {
      employeeId,
      tenantId,
      leaveTypeId: { [Op.in]: casualTypes.map((type) => type.id) },
    },
  });
  if (existing) return existing;

  let joinedOn = joiningDate;
  if (!joinedOn) {
    const emp = await empPersonal.findOne({
      where: { id: employeeId, tenantId },
      attributes: ["joiningDate"],
      raw: true,
    });
    joinedOn = emp?.joiningDate;
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const settings = await loadLeaveCreditSettings(tenantId, branchId);
  const credit = casualLeaveCreditForMonth(joinedOn, year, month, settings);
  const assigned = credit == null ? settings.fullCredit : credit;

  return leaveBalance.create({
    employeeId,
    tenantId,
    branchId: branchId || null,
    leaveTypeId: leaveType.id,
    year,
    month,
    totalAssigned: assigned,
    usedLeaves: 0,
    carryForwarded: 0,
    remainingLeaves: assigned,
    createdBy: createdBy || null,
  });
}

module.exports = {
  assignInitialCasualLeave,
  casualLeaveCreditForMonth,
  loadLeaveCreditSettings,
  normalizeLeaveCreditSettings,
  DEFAULT_LEAVE_CREDIT_SETTINGS,
};
