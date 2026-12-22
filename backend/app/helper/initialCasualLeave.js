const { Op } = require("sequelize");
const leaveBalance = require("../models/leaveBalance");
const leaveMaster = require("../models/leaveMaster");

function isCasualLeave(type) {
  const name = String(type?.leaveName || "").toLowerCase().trim();
  const code = String(type?.leaveCode || "").trim();
  return name === "cl" || name === "casual leave" || name.includes("casual") || code === "001";
}

/**
 * Give a newly approved or newly added employee 1 Casual Leave for the current month.
 * Existing CL balances are left unchanged so the leave is added only once.
 */
async function assignInitialCasualLeave({ employeeId, tenantId, branchId, createdBy }) {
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

  const now = new Date();
  return leaveBalance.create({
    employeeId,
    tenantId,
    branchId: branchId || null,
    leaveTypeId: leaveType.id,
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    totalAssigned: 1,
    usedLeaves: 0,
    carryForwarded: 0,
    remainingLeaves: 1,
    createdBy: createdBy || null,
  });
}

module.exports = { assignInitialCasualLeave };
