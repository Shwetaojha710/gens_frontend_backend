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

function parseJoiningDay(value) {
  if (!value) return null;
  const strict = moment(value, ["YYYY-MM-DD", "DD/MM/YYYY", moment.ISO_8601], true);
  const parsed = strict.isValid() ? strict : moment(value);
  return parsed.isValid() ? parsed.startOf("day") : null;
}

/** Credits the system could have stored for this month with this joining date (same rules as above). */
function storedCreditCandidates(joiningDate, year, month, settings) {
  const credit = casualLeaveCreditForMonth(joiningDate, year, month, settings);
  // assignInitialCasualLeave falls back to fullCredit, salary generation to postProbationCredit.
  return credit == null ? [settings.fullCredit, settings.postProbationCredit] : [credit];
}

const sameCredit = (a, b) => Math.abs(Number(a) - Number(b)) < 0.05;

/**
 * After a joining-date change, re-apply the Casual Leave credit rule to the
 * employee's existing CL balance rows. Nothing else is touched:
 * - no rows are created or deleted (no duplicate allocation)
 * - months whose salary is already generated (a bill exists) are left as they are
 * - a row is changed only when its totalAssigned is exactly what the OLD joining
 *   date gave, so manually assigned balances are never overwritten
 * - a row is skipped when the lower credit would make the remaining balance negative
 * - only totalAssigned, remainingLeaves (same difference) and updatedBy change
 * All row updates run in one transaction; on error nothing is saved.
 * Running it again with the same dates changes nothing.
 */
async function recalculateCasualLeaveForJoiningDate({
  employeeId,
  tenantId,
  branchId,
  oldJoiningDate,
  newJoiningDate,
  updatedBy,
}) {
  const oldDay = parseJoiningDay(oldJoiningDate);
  const newDay = parseJoiningDay(newJoiningDate);
  const summary = {
    changed: false,
    oldJoiningDate: oldDay ? oldDay.format("YYYY-MM-DD") : null,
    newJoiningDate: newDay ? newDay.format("YYYY-MM-DD") : null,
    updated: [],
    skipped: [],
  };
  if (!employeeId || !tenantId || !newDay) return summary;
  if (oldDay && oldDay.isSame(newDay, "day")) return summary;

  const bill = require("../models/bill");
  const types = await leaveMaster.findAll({ where: { tenantId }, attributes: ["id", "leaveName", "leaveCode"], raw: true });
  const casualTypeIds = types.filter(isCasualLeave).map((type) => type.id);
  if (!casualTypeIds.length) return summary;

  const bills = await bill.findAll({
    where: { tenantId, employeeId },
    attributes: ["year", "month"],
    raw: true,
  });
  const lockedMonths = new Set(bills.map((b) => `${Number(b.year)}-${Number(b.month)}`));

  const settingsCache = {};
  const settingsFor = async (rowBranchId) => {
    const key = String(rowBranchId || branchId || "");
    if (!settingsCache[key]) settingsCache[key] = await loadLeaveCreditSettings(tenantId, rowBranchId || branchId);
    return settingsCache[key];
  };

  const t = await leaveBalance.sequelize.transaction();
  try {
    const rows = await leaveBalance.findAll({
      where: { employeeId, tenantId, leaveTypeId: { [Op.in]: casualTypeIds } },
      order: [["year", "ASC"], ["month", "ASC"]],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    for (const row of rows) {
      const year = Number(row.year);
      const month = Number(row.month);
      const label = { id: row.id, year, month };
      if (!year || !month) {
        summary.skipped.push({ ...label, reason: "Month not set on balance row" });
        continue;
      }
      if (lockedMonths.has(`${year}-${month}`)) {
        summary.skipped.push({ ...label, reason: "Salary already generated for this month" });
        continue;
      }

      const settings = await settingsFor(row.branchId);
      const stored = Number(row.totalAssigned || 0);
      const oldCandidates = storedCreditCandidates(oldDay ? oldDay.format("YYYY-MM-DD") : null, year, month, settings);
      if (!oldCandidates.some((c) => sameCredit(c, stored))) {
        summary.skipped.push({ ...label, reason: "Balance was assigned manually or with different settings" });
        continue;
      }

      const newCredit = casualLeaveCreditForMonth(newDay.format("YYYY-MM-DD"), year, month, settings);
      if (newCredit == null || sameCredit(newCredit, stored)) continue;

      const oldRemaining = Number(row.remainingLeaves || 0);
      const newRemaining = Number((oldRemaining + (newCredit - stored)).toFixed(1));
      if (newRemaining < 0) {
        summary.skipped.push({ ...label, reason: "Leave already used is more than the new credit" });
        continue;
      }

      await leaveBalance.update(
        {
          totalAssigned: Number(newCredit).toFixed(1),
          remainingLeaves: newRemaining.toFixed(1),
          updatedBy: updatedBy || null,
        },
        { where: { id: row.id }, transaction: t },
      );
      summary.updated.push({
        ...label,
        leaveTypeId: row.leaveTypeId,
        oldCredit: stored,
        newCredit: Number(newCredit),
        oldRemaining,
        newRemaining,
      });
    }

    await t.commit();
  } catch (error) {
    await t.rollback();
    throw error;
  }
  summary.changed = summary.updated.length > 0;
  return summary;
}

/**
 * Called after an employee save. Never throws: a leave recalculation problem must
 * not fail the profile update. Writes one audit row when balances changed.
 * Returns the summary, or null when the joining date did not change.
 */
async function recalcLeaveAfterJoiningDateChange({ req, employeeId, tenantId, branchId, oldJoiningDate }) {
  try {
    const fresh = await empPersonal.findOne({
      where: { id: employeeId, tenantId },
      attributes: ["joiningDate", "branchId"],
      raw: true,
    });
    if (!fresh) return null;
    const oldDay = parseJoiningDay(oldJoiningDate);
    const newDay = parseJoiningDay(fresh.joiningDate);
    if (!newDay || (oldDay && oldDay.isSame(newDay, "day"))) return null;

    const summary = await recalculateCasualLeaveForJoiningDate({
      employeeId,
      tenantId,
      branchId: fresh.branchId || branchId,
      oldJoiningDate,
      newJoiningDate: fresh.joiningDate,
      updatedBy: req?.users?.id,
    });
    if (summary.changed) {
      const { writeAudit } = require("./auditLog");
      await writeAudit({
        req,
        actionType: "LEAVE_BALANCE_JOINING_RECALC",
        referenceId: employeeId,
        employeeId,
        oldValue: { joiningDate: summary.oldJoiningDate, rows: summary.updated.map((r) => ({ id: r.id, year: r.year, month: r.month, totalAssigned: r.oldCredit, remainingLeaves: r.oldRemaining })) },
        newValue: { joiningDate: summary.newJoiningDate, rows: summary.updated.map((r) => ({ id: r.id, year: r.year, month: r.month, totalAssigned: r.newCredit, remainingLeaves: r.newRemaining })) },
        remarks: `CL balance recalculated after joining date change (${summary.updated.length} month(s))`,
      });
    }
    return summary;
  } catch (error) {
    console.error("Joining-date leave recalculation failed:", error?.message || error);
    return { changed: false, error: "Leave balance could not be recalculated" };
  }
}

module.exports = {
  assignInitialCasualLeave,
  recalculateCasualLeaveForJoiningDate,
  recalcLeaveAfterJoiningDateChange,
  casualLeaveCreditForMonth,
  loadLeaveCreditSettings,
  normalizeLeaveCreditSettings,
  DEFAULT_LEAVE_CREDIT_SETTINGS,
};
