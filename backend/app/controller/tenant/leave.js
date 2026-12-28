const Helper = require("../../helper/helper");
const leaveMaster = require("../../models/leaveMaster");
const leaveBalance = require("../../models/leaveBalance");
const leave_application = require("../../models/leave_application");
const moment = require("moment");
const empPersonal = require("../../models/empPersonal");
const leave_balance = require("../../models/leaveBalance");
const holiday = require("../../models/holiday");
const HolidayType = require("../../models/HolidayType");
const { Op } = require("sequelize");
const sequelize = require("../../connection/connection");
const { writeAudit, toPlain } = require("../../helper/auditLog");
const {
  casualLeaveCreditForMonth,
  loadLeaveCreditSettings,
  normalizeLeaveCreditSettings,
} = require("../../helper/initialCasualLeave");
const leaveCreditSetting = require("../../models/leaveCreditSetting");



exports.createLeave = async (req, res) => {
  const {
    leaveName,
    leaveCode,
    isPaid,
    allowedPerYear,
    carryForward,
    enCashable,
    maxCarryForward,
    genderRestriction,
    requiresApproval,
    applyBeforeDays,
    description,
  } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  try {
    if (!branchId || branchId == "null") {
      return Helper.response(false, "BranchId is required!", {}, res, 200);
    }

    const leave_master = new leaveMaster();

    const existingLeave = await leaveMaster.findOne({
      where: { leaveName, leaveCode, tenantId, branchId },
    });
    if (existingLeave) {
      return Helper.response(
        false,
        "Leave name or code already exists for this tenant.",
        [],
        res,
        400,
      );
    }

    leave_master.leaveName = leaveName;
    leave_master.leaveCode = leaveCode;
    leave_master.isPaid = isPaid;
    leave_master.allowedPerYear = allowedPerYear;
    leave_master.carryForward = carryForward;
    leave_master.enCashable = enCashable;
    leave_master.genderRestriction = genderRestriction;
    leave_master.requiresApproval = requiresApproval;
    leave_master.applyBeforeDays = applyBeforeDays;
    leave_master.description = description;
    leave_master.tenantId = tenantId;
    leave_master.branchId = branchId;
    leave_master.maxCarryForward = maxCarryForward;

    if (await leave_master.save()) {
      await writeAudit({
        req,
        actionType: "LEAVE_TYPE_CREATE",
        referenceId: leave_master.id,
        oldValue: null,
        newValue: leave_master,
        remarks: `Leave type created: ${leaveName}`,
      });
      return Helper.response(
        true,
        "Leave created successfully.",
        leave_master,
        res,
        200,
      );
    }
    return Helper.response(false, "Failed to create leave.", [], res, 400);
  } catch (error) {
    console.error("Error creating deduction:", error);
    return Helper.response(false, "Internal server error.", [], res, 500);
  }
};

exports.getLeaves = async (req, res) => {
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  try {
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    const leaves = await leaveMaster.findAll({
      where: { tenantId, branchId },
    });

    return Helper.response(
      true,
      "Leave fetched successfully.",
      leaves,
      res,
      200,
    );
  } catch (error) {
    console.error("Error creating deduction:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.updatedLeave = async (req, res) => {
  const {
    id,
    leaveName,
    leaveCode,
    isPaid,
    allowedPerYear,
    carryForward,
    enCashable,
    genderRestriction,
    maxCarryForward,
    requiresApproval,
    applyBeforeDays,
    description,
  } = req.body;

  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  try {
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    const existingLeave = await leaveMaster.findOne({
      where: { id, branchId },
    });
    const oldLeave = toPlain(existingLeave);

    existingLeave.leaveName = leaveName;
    existingLeave.leaveCode = leaveCode;
    existingLeave.isPaid = isPaid;
    existingLeave.allowedPerYear = allowedPerYear;
    existingLeave.carryForward = carryForward;
    existingLeave.enCashable = enCashable;
    existingLeave.genderRestriction = genderRestriction;
    existingLeave.requiresApproval = requiresApproval;
    existingLeave.applyBeforeDays = applyBeforeDays;
    existingLeave.description = description;
    existingLeave.tenantId = tenantId;
    existingLeave.branchId = branchId;
    existingLeave.maxCarryForward = maxCarryForward;
    existingLeave.updatedBy = req.users && req.users.id;

    if (await existingLeave.save()) {
      await writeAudit({
        req,
        actionType: "LEAVE_TYPE_UPDATE",
        referenceId: existingLeave.id,
        oldValue: oldLeave,
        newValue: existingLeave,
        remarks: `Leave type updated: ${leaveName}`,
      });
      return Helper.response(
        true,
        "Leave updated successfully.",
        existingLeave,
        res,
        200,
      );
    }
    return Helper.response(false, "Failed to create leave.", [], res, 400);
  } catch (error) {
    console.error("Error creating leaves:", error);
    return Helper.response(false, "Internal server error.", [], res, 500);
  }
};

exports.destroy = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    const branchId = req.users && req.users.branchId;
    const { id } = req.body;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, "tenantId is required!", {}, res, 200);
    }
    const oldLeave = await leaveMaster.findOne({ where: { id }, raw: true });
    const recordDestroy = await leaveMaster.destroy({ where: { id } });
    if (recordDestroy) {
      await writeAudit({
        req,
        actionType: "LEAVE_TYPE_DELETE",
        referenceId: id,
        oldValue: oldLeave,
        newValue: null,
        remarks: `Leave type deleted: ${oldLeave?.leaveName || id}`,
      });
      return Helper.response(
        true,
        "Leave deleted successfully.",
        recordDestroy,
        res,
        200,
      );
    }
    return Helper.response(false, "Failed to create leave.", [], res, 400);
  } catch (error) {
    console.error("Error creating leaves:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.assignLeave = async (req, res) => {
  const {
    employeeId,
    leaveTypeId,
    year,
    month,
    totalAssigned,
    carryForwarded = 0,
  } = req.body;

  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  if (
    !employeeId ||
    !leaveTypeId ||
    !year ||
    !totalAssigned ||
    !tenantId ||
    !month
  ) {
    return Helper.response(false, "Required fields missing", [], res, 200);
  }

  try {
    const existing = await leaveBalance.findOne({
      where: { employeeId, leaveTypeId, year,month, branchId },
    });
    const usedLeaves = existing ? existing.usedLeaves : 0;
    const remainingLeaves =
      parseFloat(totalAssigned) +
      parseFloat(carryForwarded) -
      parseFloat(usedLeaves);
    if (existing) {
      // await existing.update({
      //     totalAssigned,
      //     carryForwarded,
      //     remainingLeaves
      // });
      return Helper.response(false, "Already Data Exists", [], res, 200);
    }
    const assignLeave = new leaveBalance();
    assignLeave.employeeId = employeeId;
    assignLeave.branchId = branchId;
    assignLeave.leaveTypeId = leaveTypeId;
    assignLeave.year = year;
    assignLeave.totalAssigned = totalAssigned;
    assignLeave.carryForwarded = carryForwarded;
    assignLeave.tenantId = tenantId;
    assignLeave.remainingLeaves = remainingLeaves;
    assignLeave.usedLeaves = usedLeaves;
    assignLeave.createdBy = req.users && req.users.id;
    assignLeave.month = month;
    assignLeave.branchId = branchId;

    if (await assignLeave.save()) {
      await writeAudit({
        req,
        actionType: "LEAVE_ASSIGN_CREATE",
        referenceId: assignLeave.id,
        employeeId,
        oldValue: null,
        newValue: assignLeave,
        remarks: `Leave balance assigned for ${month}/${year}`,
      });
      return Helper.response(
        true,
        "Leave balance assigned",
        assignLeave,
        res,
        200,
      );
    }
    return Helper.response(false, "Unable to assign leave!", [], res, 200);
  } catch (error) {
    console.error("Assign Leave Error:", error);
    return Helper.response(false, "Server error", error, res, 500);
  }
};

exports.updateAssignedLeave = async (req, res) => {
  const {
    id,
    employeeId,
    leaveTypeId,
    year,
    month,
    totalAssigned,
    carryForwarded = 0,
  } = req.body;
  const tenantId = req.users?.tenantId;

  const branchId = req.users && req.users.branchId;

  if (
    !employeeId ||
    !leaveTypeId ||
    !year ||
    !totalAssigned ||
    !tenantId ||
    !month
  ) {
    return Helper.response(false, "Required fields missing", [], res, 400);
  }
  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  try {
    // const existRecord = await leaveBalance.findOne({ where: { id } });
    // if (!existRecord) {
    //   return Helper.response(false, "No Record Found", [], res, 404);
    // }

    const existing = await leaveBalance.findOne({
      where: { employeeId, year, id, month, branchId },
    });
    if (!existing) {
      return Helper.response(false, "No Record Found", [], res, 404);
    }

    const usedLeaves = existing ? parseFloat(existing.usedLeaves) : 0;
    const remainingLeaves =
      parseFloat(totalAssigned) + parseFloat(carryForwarded) - usedLeaves;

    if (existing) {
      const oldAssigned = toPlain(existing);
      await existing.update({
        leaveTypeId,
        year,
        branchId,
        totalAssigned,
        carryForwarded,
        remainingLeaves,
      });
      await writeAudit({
        req,
        actionType: "LEAVE_ASSIGN_UPDATE",
        referenceId: existing.id,
        employeeId,
        oldValue: oldAssigned,
        newValue: existing,
        remarks: `Leave balance updated for ${month}/${year}`,
      });
      return Helper.response(true, "Leave balance updated", existing, res, 200);
    }

    // const assignLeave = await leaveBalance.create({
    //   employeeId,
    //   leaveTypeId,
    //   year,
    //   totalAssigned,
    //   carryForwarded,
    //   tenantId,
    //   remainingLeaves,
    //   usedLeaves,
    //   createdBy: req.users?.id
    // });

    return Helper.response(
      true,
      "Leave balance assigned",
      assignLeave,
      res,
      200,
    );
  } catch (error) {
    console.error("Error creating/updating leaves:", error);
    return Helper.response(false, "Internal server error.", [], res, 500);
  }
};

exports.getLeaveTypes = async (req, res) => {
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  try {
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    const leaveTypes = await leaveMaster.findAll({
      where: { tenantId, branchId },
    });
    const data = [];
    leaveTypes.map((r) => {
      const value = {
        value: r.id,
        label: r.leaveName,
        allowedPerYear: r.allowedPerYear,
      };
      data.push(value);
    });
    return Helper.response(
      true,
      "Leave types fetched successfully.",
      data,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching leave types:", error);
    return Helper.response(false, "Internal server error.", [], res, 500);
  }
};

exports.getLeaveByEmployee = async (req, res) => {
  const { employeeId, year } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;
  try {
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, "tenantId is required!", {}, res, 200);
    }
    let leaveBalanceData;
    if (year) {
      leaveBalanceData = await leaveBalance.findAll({
        where: { employeeId, year, tenantId, branchId },
        raw: true,
      });
    } else {
      leaveBalanceData = await leaveBalance.findAll({
        where: { employeeId, tenantId, branchId },
        raw: true,
      });
    }

    const leaveBalanceRecord = await Promise.all(
      leaveBalanceData.map(async (r) => {
        const leaveType = await leaveMaster.findByPk(r.leaveTypeId);

        return {
          ...r,
          leaveTypeName: leaveType.leaveName,
          createdAt: Helper.dateFormat(r.createdAt),
        };
      }),
    );
    if (leaveBalanceRecord.length > 0) {
      return Helper.response(
        true,
        "Leave balance fetched successfully.",
        leaveBalanceRecord,
        res,
        200,
      );
    } else {
      return Helper.response(
        false,
        "No leave balance found for this employee.",
        [],
        res,
        404,
      );
    }
  } catch (error) {
    console.error("Error fetching leave balance:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

/** Monthly leave ledger — all employees or one employee, with year/month/leave-type filters */
exports.getLeaveLedger = async (req, res) => {
  try {
    const { employeeId, year, month, leaveTypeId } = req.body;
    const tenantId = req.users && req.users.tenantId;
    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, "tenantId is required!", {}, res, 200);
    }
    if (!year) {
      return Helper.response(false, "year is required!", {}, res, 200);
    }

    const where = {
      tenantId,
      branchId,
      year: Number(year),
    };

    if (employeeId && employeeId !== "All") {
      where.employeeId = employeeId;
    }
    if (month && month !== "All" && month !== "" && month != null) {
      where.month = Number(month);
    }
    if (leaveTypeId && leaveTypeId !== "All" && leaveTypeId !== "") {
      where.leaveTypeId = leaveTypeId;
    }

    const leaveBalanceData = await leaveBalance.findAll({
      where,
      raw: true,
      order: [
        ["year", "DESC"],
        ["month", "ASC"],
      ],
    });

    if (!leaveBalanceData.length) {
      return Helper.response(false, "No leave ledger data found.", [], res, 200);
    }

    const empIds = [...new Set(leaveBalanceData.map((r) => r.employeeId).filter(Boolean))];
    const typeIds = [...new Set(leaveBalanceData.map((r) => r.leaveTypeId).filter(Boolean))];

    const [employees, leaveTypes] = await Promise.all([
      empIds.length
        ? empPersonal.findAll({
            where: { id: { [Op.in]: empIds } },
            attributes: ["id", "firstName", "lastName", "empCode", "joiningDate"],
            raw: true,
          })
        : [],
      typeIds.length
        ? leaveMaster.findAll({
            where: { id: { [Op.in]: typeIds } },
            attributes: ["id", "leaveName", "leaveCode"],
            raw: true,
          })
        : [],
    ]);

    const empMap = Object.fromEntries(
      employees.map((e) => [
        e.id,
        {
          employeeName: `${e.firstName || ""} ${e.lastName || ""}`.trim(),
          empCode: e.empCode || "",
          joiningDate: e.joiningDate || null,
        },
      ]),
    );
    const typeMap = Object.fromEntries(
      leaveTypes.map((t) => [t.id, { leaveTypeName: t.leaveName, leaveCode: t.leaveCode }]),
    );

    const isCompOffLeave = (type) => {
      const name = String(type?.leaveTypeName || "").toLowerCase();
      const code = String(type?.leaveCode || "");
      return code === "002" || name.includes("comp");
    };

    const isCLLeave = (type) => {
      const name = String(type?.leaveTypeName || "")
        .toLowerCase()
        .trim();
      const code = String(type?.leaveCode || "");
      return (
        name === "cl" ||
        name === "casual leave" ||
        name.includes("casual") ||
        code === "001"
      );
    };

    const leaveCreditSettings = await loadLeaveCreditSettings(tenantId, branchId);

    /** CL credit comes from the branch leave-credit setting. Comp Off / others → 0. */
    const getMonthlyLeaveCredit = (type, joiningDate, year, month) => {
      if (!type || isCompOffLeave(type)) return 0;
      if (!isCLLeave(type)) return 0;

      const credit = casualLeaveCreditForMonth(joiningDate, year, month, leaveCreditSettings);
      return credit == null ? leaveCreditSettings.postProbationCredit : credit;
    };

    const result = leaveBalanceData.map((r) => {
      const totalAssigned = Number(r.totalAssigned || 0);
      const usedLeaves = Number(r.usedLeaves || 0);
      const carryForwarded = Number(r.carryForwarded || 0);
      const typeInfo = typeMap[r.leaveTypeId] || {};
      const empInfo = empMap[r.employeeId] || {};
      const monthlyLeaveCredit = getMonthlyLeaveCredit(
        typeInfo,
        empInfo.joiningDate,
        r.year,
        r.month,
      );
      // Remaining = carry forwarded - used + monthly leave (never below 0)
      // Comp Off: monthlyLeaveCredit = 0 → no +2
      const remainingLeaves = Math.max(
        0,
        Number((carryForwarded - usedLeaves + monthlyLeaveCredit).toFixed(1)),
      );

      return {
        ...r,
        employeeName: empInfo.employeeName || "",
        empCode: empInfo.empCode || "",
        leaveTypeName: typeInfo.leaveTypeName || "",
        leaveCode: typeInfo.leaveCode || "",
        totalAssigned,
        usedLeaves,
        carryForwarded,
        monthlyLeaveCredit,
        remainingLeaves,
        availableLeaves: remainingLeaves,
        prevremainingLeaves: Number(r.prevremainingLeaves || 0),
        prevusedLeaves: Number(r.prevusedLeaves || 0),
      };
    });

    return Helper.response(true, "Leave ledger fetched successfully.", result, res, 200);
  } catch (error) {
    console.error("Error fetching leave ledger:", error);
    return Helper.response(false, error?.message || "Internal server error", [], res, 500);
  }
};

// exports.applyForLeave = async (req, res) => {
//   const {
//     employeeId,
//     leaveTypeId,
//     fromDate,
//     toDate,
//     reason,
//     duration_type = "full",
//   } = req.body;

//   const tenantId = req.users?.tenantId;
//   const createdBy = req.users?.id;
//   const branchId = req.users && req.users.branchId;

//   if (!employeeId || !leaveTypeId || !tenantId) {
//     return Helper.response(false, "Required fields missing", [], res, 200);
//   }

//   if (!branchId || branchId == "null") {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }

//   try {
//     const leavePeriods = [];

//     // Case 1: Both dates are missing → save null values
//     // if (!fromDate && !toDate) {
//     //   leavePeriods.push({ fromDate: null, toDate: null });
//     // }
//     // Case 2: Only one date is provided → save that date, other null
//     if (fromDate && !toDate) {
//       leavePeriods.push({ fromDate, toDate: null });
//     } else if (!fromDate && toDate) {
//       leavePeriods.push({ fromDate: null, toDate });
//     }
//     // Case 3: Both dates provided → split if month/year changes
//     else {
//       const start = moment(fromDate, "YYYY-MM-DD");
//       const end = moment(toDate, "YYYY-MM-DD");

//       if (start.month() !== end.month() || start.year() !== end.year()) {
//         // First month
//         const firstMonthEnd = moment(start).endOf("month");
//         leavePeriods.push({
//           fromDate: start.format("YYYY-MM-DD"),
//           toDate: firstMonthEnd.format("YYYY-MM-DD"),
//         });

//         // Second month
//         const secondMonthStart = moment(end).startOf("month");
//         leavePeriods.push({
//           fromDate: secondMonthStart.format("YYYY-MM-DD"),
//           toDate: end.format("YYYY-MM-DD"),
//         });
//       } else {
//         leavePeriods.push({
//           fromDate: start.format("YYYY-MM-DD"),
//           toDate: end.format("YYYY-MM-DD"),
//         });
//       }
//     }

//     const savedLeaves = [];

//     for (const period of leavePeriods) {
//       let days = 0;

//       if (period.fromDate || period.toDate) {
//         days = moment(period.toDate).diff(moment(period.fromDate), "days") + 1;
//         if (duration_type == "first_half" || duration_type == "second_half") {
//           days = 0.5;
//         }
//       }

//       // Check duplicate leave only if dates exist
//       const existsLeave = await leave_application.findOne({
//         where: {
//           employeeId,
//           tenantId,
//           leaveTypeId,
//           fromDate: period.fromDate,
//           toDate: period.toDate,
//           branchId,
//         },
//       });

//       if (existsLeave) continue;

//       const leaveApplication = await leave_application.create({
//         employeeId,
//         leaveTypeId,
//         fromDate: period.fromDate,
//         toDate: period.toDate,
//         duration_type,
//         days,
//         reason,
//         tenantId,
//         createdBy,
//         branchId,
//       });

//       savedLeaves.push(leaveApplication);
//     }
//     for (const savedLeave of savedLeaves) {
//       await writeAudit({
//         req,
//         actionType: "LEAVE_CREATE",
//         referenceId: savedLeave.id,
//         employeeId: savedLeave.employeeId,
//         oldValue: null,
//         newValue: savedLeave,
//         remarks: "Leave applied",
//       });
//     }

//     if (savedLeaves.length > 0) {
//       // Push notify reporting manager (FCM)
//       try {
//         const { notifyManagerOnLeaveApply } = require("./headerNotifications");
//         const leaveTypeRow = await leaveMaster.findByPk(leaveTypeId, {
//           attributes: ["leaveName", "leaveCode"],
//           raw: true,
//         });
//         const first = savedLeaves[0];
//         await notifyManagerOnLeaveApply({
//           employeeId,
//           tenantId,
//           branchId,
//           leaveLabel: leaveTypeRow?.leaveName || leaveTypeRow?.leaveCode || "leave",
//           days: first?.days,
//         });
//       } catch (pushErr) {
//         console.error("Leave apply push notify failed:", pushErr?.message || pushErr);
//       }

//       return Helper.response(
//         true,
//         "Leave application submitted successfully.",
//         savedLeaves,
//         res,
//         200,
//       );
//     }

//     return Helper.response(false, "Leave already exists.", [], res, 200);
//   } catch (error) {
//     console.error("Error applying for leave:", error);
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

exports.applyForLeave = async (req, res) => {
  const {
    employeeId,
    leaveTypeId,
    fromDate,
    toDate,
    reason,
    duration_type = "full",
    to_duration_type = "full",
  } = req.body;

  const tenantId = req.users?.tenantId;
  const createdBy = req.users?.id;
  const branchId = req.users && req.users.branchId;

  if (!employeeId || !leaveTypeId || !tenantId) {
    return Helper.response(false, "Required fields missing", [], res, 200);
  }

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  try {
    // Same leave-type master as get-leaves (tenant + branch scoped)
    const leaveType = await leaveMaster.findOne({
      where: { id: leaveTypeId, tenantId, branchId },
      raw: true,
    });
    if (!leaveType) {
      return Helper.response(
        false,
        "Invalid leave type for this branch. Please select a valid leave (CL / Comp off / RESTRICTED / etc).",
        [],
        res,
        200,
      );
    }

    const employee = await empPersonal.findOne({
      where: { id: employeeId, tenantId, branchId },
      attributes: ["id", "gender", "firstName", "lastName"],
      raw: true,
    });
    if (!employee) {
      return Helper.response(false, "Employee not found for this branch", [], res, 200);
    }

    // Comp off is earned by working extra days, so gender on the leave type
    // must not block the application. Other leave types keep their rule.
    const compOffName = String(leaveType.leaveName || "").toLowerCase().replace(/[^a-z]/g, "");
    const compOffCode = String(leaveType.leaveCode || "").toLowerCase().replace(/[^a-z]/g, "");
    const isCompOffLeave =
      compOffName.includes("compoff") || compOffCode === "co" || compOffCode.includes("compoff");

    // genderRestriction: male | female | all
    const genderRule = String(leaveType.genderRestriction || "all").toLowerCase();
    if (genderRule !== "all" && !isCompOffLeave) {
      const empGender = String(employee.gender || "").toLowerCase();
      if (!empGender || empGender !== genderRule) {
        return Helper.response(
          false,
          `Leave type "${leaveType.leaveName}" is restricted to ${genderRule} employees only.`,
          [],
          res,
          200,
        );
      }
    }

    // applyBeforeDays: leave start must be at least N days from today
    const applyBeforeDays = Number(leaveType.applyBeforeDays || 0);
    const leaveStart = fromDate || toDate;
    if (leaveStart && applyBeforeDays > 0) {
      const minApplyDate = moment().startOf("day").add(applyBeforeDays, "days");
      const startMom = moment(leaveStart, "YYYY-MM-DD").startOf("day");
      if (!startMom.isValid()) {
        return Helper.response(false, "Invalid leave date", [], res, 200);
      }
      if (startMom.isBefore(minApplyDate)) {
        return Helper.response(
          false,
          `Leave type "${leaveType.leaveName}" must be applied at least ${applyBeforeDays} day(s) in advance.`,
          [],
          res,
          200,
        );
      }
    }

    const isRestrictedLeave =
      String(leaveType.leaveCode || "")
        .toLowerCase()
        .startsWith("rh") ||
      String(leaveType.leaveName || "")
        .toLowerCase()
        .includes("restricted");

    // RESTRICTED / RH: fromDate must be an active restricted holiday
    if (isRestrictedLeave) {
      if (!fromDate) {
        return Helper.response(
          false,
          "Restricted leave requires a valid holiday date.",
          [],
          res,
          200,
        );
      }
      const rhTypes = await HolidayType.findAll({
        where: {
          tenantId,
          branchId,
          status: "active",
          name: { [Op.iLike]: "%restricted%" },
        },
        attributes: ["id"],
        raw: true,
      });
      const rhTypeIds = rhTypes.map((t) => t.id);
      if (!rhTypeIds.length) {
        return Helper.response(
          false,
          "No Restricted holiday type configured for this branch",
          [],
          res,
          200,
        );
      }
      const rhHoliday = await holiday.findOne({
        where: {
          tenantId,
          branchId,
          date: fromDate,
          status: "active",
          holiday_type: { [Op.in]: rhTypeIds },
        },
        raw: true,
      });
      if (!rhHoliday) {
        return Helper.response(
          false,
          "Selected date is not a Restricted Holiday. Please choose a valid RH date.",
          [],
          res,
          200,
        );
      }
    }

    const leavePeriods = [];

    // Case 2: Only one date is provided → save that date, other null
    if (fromDate && !toDate) {
      leavePeriods.push({ fromDate, toDate: null });
    } else if (!fromDate && toDate) {
      leavePeriods.push({ fromDate: null, toDate });
    }
    // Case 3: Both dates provided → split if month/year changes
    else {
      const start = moment(fromDate, "YYYY-MM-DD");
      const end = moment(toDate, "YYYY-MM-DD");

      if (start.month() !== end.month() || start.year() !== end.year()) {
        const firstMonthEnd = moment(start).endOf("month");
        leavePeriods.push({
          fromDate: start.format("YYYY-MM-DD"),
          toDate: firstMonthEnd.format("YYYY-MM-DD"),
        });

        const secondMonthStart = moment(end).startOf("month");
        leavePeriods.push({
          fromDate: secondMonthStart.format("YYYY-MM-DD"),
          toDate: end.format("YYYY-MM-DD"),
        });
      } else {
        leavePeriods.push({
          fromDate: start.format("YYYY-MM-DD"),
          toDate: end.format("YYYY-MM-DD"),
        });
      }
    }

    // Initial status from leave-type requiresApproval (same master as get-leaves)
    const initialStatus = leaveType.requiresApproval === false ? "approved" : "pending";

    const savedLeaves = [];

    for (let periodIndex = 0; periodIndex < leavePeriods.length; periodIndex++) {
      const period = leavePeriods[periodIndex];
      let days = 0;
      // First segment uses from duration; last segment uses to duration
      const periodFromDur =
        periodIndex === 0 ? duration_type || "full" : "full";
      const periodToDur =
        periodIndex === leavePeriods.length - 1
          ? to_duration_type || duration_type || "full"
          : "full";

      if (period.fromDate || period.toDate) {
        const startIso = period.fromDate || period.toDate;
        const endIso = period.toDate || period.fromDate;
        days = moment(endIso).diff(moment(startIso), "days") + 1;

        if (startIso === endIso) {
          days = periodFromDur === "full" ? 1 : 0.5;
        } else {
          if (
            periodFromDur === "first_half" ||
            periodFromDur === "second_half"
          ) {
            days -= 0.5;
          }
          if (periodToDur === "first_half" || periodToDur === "second_half") {
            days -= 0.5;
          }
        }
        days = Math.max(0, days);
      }

      const existsLeave = await leave_application.findOne({
        where: {
          employeeId,
          tenantId,
          leaveTypeId,
          fromDate: period.fromDate,
          toDate: period.toDate,
          branchId,
          status: { [Op.ne]: "self_declined" },
        },
      });

      if (existsLeave) continue;

      const leaveApplication = await leave_application.create({
        employeeId,
        leaveTypeId,
        fromDate: period.fromDate,
        toDate: period.toDate,
        duration_type: periodFromDur,
        to_duration_type: periodToDur,
        days,
        reason,
        tenantId,
        createdBy,
        branchId,
        status: initialStatus,
      });

      savedLeaves.push(leaveApplication);
    }
    for (const savedLeave of savedLeaves) {
      await writeAudit({
        req,
        actionType: "LEAVE_CREATE",
        referenceId: savedLeave.id,
        employeeId: savedLeave.employeeId,
        oldValue: null,
        newValue: savedLeave,
        remarks: `Leave applied (${leaveType.leaveName}/${leaveType.leaveCode})`,
      });
    }

    if (savedLeaves.length > 0) {
      try {
        const { notifyManagerOnLeaveApply } = require("./headerNotifications");
        const first = savedLeaves[0];
        await notifyManagerOnLeaveApply({
          employeeId,
          tenantId,
          branchId,
          leaveLabel: leaveType.leaveName || leaveType.leaveCode || "leave",
          days: first?.days,
        });
      } catch (pushErr) {
        console.error("Leave apply push notify failed:", pushErr?.message || pushErr);
      }

      return Helper.response(
        true,
        "Leave application submitted successfully.",
        savedLeaves,
        res,
        200,
      );
    }

    return Helper.response(false, "Leave already exists.", [], res, 200);
  } catch (error) {
    console.error("Error applying for leave:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

exports.deleteAssignedLeave = async (req, res) => {
  try {
    const { id } = req.body;

    if (!id) {
      return Helper.response(false, "Id is Required!", {}, res, 200);
    }

    const oldAssigned = await leaveBalance.findOne({ where: { id }, raw: true });
    const deleteLeave = await leaveBalance.destroy({
      where: {
        id,
      },
    });
    if (deleteLeave) {
      await writeAudit({
        req,
        actionType: "LEAVE_ASSIGN_DELETE",
        referenceId: id,
        employeeId: oldAssigned?.employeeId,
        oldValue: oldAssigned,
        newValue: null,
        remarks: "Leave balance deleted",
      });
    }
    return Helper.response(true, "Leave Deleted Successfully", [], res, 200);
  } catch (error) {
    console.error("Error applying for leave:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};
// exports.applyForLeave = async (req, res) => {
//   const {
//     employeeId,
//     leaveTypeId,
//     fromDate,
//     toDate,
//     reason,
//     duration_type = "full",
//   } = req.body;
//   const tenantId = req.users && req.users.tenantId;
//   const createdBy = req.users && req.users.id;

//   if (!employeeId || !leaveTypeId || !tenantId) {
//     return Helper.response(false, "Required fields missing", [], res, 200);
//   }

//   try {
//     let days = moment(toDate).diff(moment(fromDate), "days") + 1;
//     if (duration_type === "first_half" || duration_type === "second_half") {
//       days = 0.5;
//     }
//     const existsLeave = await leave_application.findOne({
//       where: {
//         employeeId,
//         leaveTypeId,
//         fromDate,
//         toDate,
//         duration_type,
//         days,
//         tenantId,
//       },
//     });
//     if (existsLeave) {
//       return Helper.response(false, "Data Already Exists", {}, res, 200);
//     }

//     const leaveApplication = new leave_application();
//     leaveApplication.employeeId = employeeId;
//     leaveApplication.leaveTypeId = leaveTypeId;
//     leaveApplication.fromDate = fromDate;
//     leaveApplication.duration_type = duration_type;
//     leaveApplication.toDate = toDate;
//     leaveApplication.days = days;
//     leaveApplication.reason = reason;
//     leaveApplication.tenantId = tenantId;
//     leaveApplication.createdBy = createdBy;

//     if (await leaveApplication.save()) {
//       return Helper.response(
//         true,
//         "Leave application submitted successfully.",
//         leaveApplication,
//         res,
//         200
//       );
//     }
//     return Helper.response(false, "Failed to apply for leave.", [], res, 400);
//   } catch (error) {
//     console.error("Error applying for leave:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

//commented By 17-11-2025
// exports.getAppliedLeaves = async (req, res) => {
//   const tenantId = req.users && req.users.tenantId;
//   const employeeId = req.users && req.users.id;

//   try {
//     const appliedLeaves = await leave_application.findAll({
//       where: { tenantId },
//       order: [["appliedOn", "DESC"]],
//       raw:true
//     });

//     const all = await Promise.all(
//       appliedLeaves.map(async (r) => {
//         const employee = await empPersonal.findByPk(r.employeeId, {
//           attributes: ["firstName", "lastName", "email"],
//         });
//         // const leaveType = await leaveMaster.findByPk(r.leaveTypeId);
//         const leaveType=await leaveMaster.findOne({
//           where:{
//             id:r.leaveTypeId
//           }
//         })
//         return {
//           leaveTypeId: r?.leaveTypeId,
//           id: r?.id,
//           employeeId: r?.employeeId,
//           employeeName: `${employee?.firstName} ${employee?.lastName}`,
//           employeeEmail: employee?.email,
//           appliedOn: r.appliedOn,
//           reason: r.reason,
//           duration_type_name: r?.duration_type == "full"
//               ? "Full Day"
//               : r?.duration_type === "first_half"
//               ? "First Half"
//               : "Second Half",
//           duration_type: r?.duration_type,
//           fromDate: r.fromDate,
//           toDate: r.toDate,
//           days: r.days,
//           status: r.status,
//           leaveName: leaveType.leaveName,
//           leaveCode: leaveType.leaveCode,
//           createdAt: Helper.dateFormat(r.createdAt),
//         };
//       })
//     );
//     if (all.length > 0) {
//       return Helper.response(
//         true,
//         "Applied leaves fetched successfully.",
//         all,
//         res,
//         200
//       );
//     } else {
//       return Helper.response(
//         false,
//         "No applied leaves found for this employee.",
//         [],
//         res,
//         404
//       );
//     }
//   } catch (error) {
//     console.error("Error fetching applied leaves:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

// exports.getAppliedLeaves = async (req, res) => {

//   const tenantId = req.users?.tenantId;
//   const branchId = req.users && req.users.branchId;

//   if (!branchId || branchId=='null') {
//       return Helper.response(false, "branchId is required!", {}, res, 200);
//   }

//   try {

//     const appliedLeaves = await leave_application.findAll({
//       where: { tenantId,branchId },
//       order: [["appliedOn", "DESC"]],
//       raw: true,
//     });

//     if (appliedLeaves.length == 0) {
//       return Helper.response(false, "No applied leaves found", [], res, 404);
//     }

//     const employeeIds = [...new Set(appliedLeaves.map(a => a.employeeId))];
//     const leaveTypeIds = [...new Set(appliedLeaves.map(a => a.leaveTypeId))];

//     // Fetch employees once
//     const employees = await empPersonal.findAll({
//       where: { id: { [Op.in]: employeeIds } ,branchId },
//       attributes: ["id", "firstName", "lastName", "email"],
//       raw: true,
//     });

//     const employeeMap = Object.fromEntries(
//       employees.map(e => [e.id, e])
//     );

//     // Fetch leave types once
//     const leaveTypes = await leaveMaster.findAll({
//       where: { id: { [Op.in]: leaveTypeIds } ,branchId },
//       raw: true,
//     });

//     const leaveTypeMap = Object.fromEntries(
//       leaveTypes.map(l => [l.id, l])
//     );

//     const final = appliedLeaves.map(r => ({
//       ...r,
//       employeeName: `${employeeMap[r.employeeId]?.firstName} ${employeeMap[r.employeeId]?.lastName}`,
//       employeeEmail: employeeMap[r.employeeId]?.email,
//       leaveName: leaveTypeMap[r.leaveTypeId]?.leaveName,
//       leaveCode: leaveTypeMap[r.leaveTypeId]?.leaveCode,
//       duration_type_name:
//         r.duration_type == "full"
//           ? "Full Day"
//           : r.duration_type == "first_half"
//           ? "First Half"
//           : "Second Half",
//     }));

//     return Helper.response(true, "Applied leaves fetched", final, res, 200);

//   } catch (error) {
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

// exports.updatedApplyLeaveStatus = async (req, res) => {
//   let { id, employeeId, leaveTypeId, status, reason, days, appliedOn } =
//     req.body;
//   const tenantId = req.users && req.users.tenantId;
//   try {
//     const year = new Date(appliedOn).getFullYear();
//     const leaveBalance = await leave_balance.findOne({
//       where: {
//         tenantId,
//         leaveTypeId: leaveTypeId,
//         employeeId,
//         year,
//       },
//     });
//     if (!leaveBalance) {
//       return Helper.response(false, "Assigned Leave First", [], res, 400);
//     }
//     const existingLeave = await leave_application.findOne({ where: { id } });

//     existingLeave.status = status;
//     existingLeave.reason = reason;
//     existingLeave.updatedBy = req.users && req.users.id;
//     // existingLeave.approverId=req.users&&req.users.id
//     if (status == "approved") {
//       existingLeave.approverId = req.users && req.users.id;
//     }
//     if (status == "rejected") {
//       existingLeave.canceledId = req.users && req.users.id;
//     }
//     if (status == "recommended") {
//       existingLeave.recommendedId = req.users && req.users.id;
//     }
//     let remainingLeaves;
//     if (await existingLeave.save()) {
//       if (leaveBalance.remainingLeaves < Number(days)) {
//         remainingLeaves = 0;
//       } else {
//         remainingLeaves = leaveBalance.remainingLeaves - Number(days);
//         days = Number(leaveBalance.usedLeaves) + Number(days);
//       }

//       //     const updateleavebalance= await leave_balance.update({
//       //            usedLeaves:days,
//       //            remainingLeaves,
//       //            updatedBy:req.users?.id
//       //     },{
//       //    where:{
//       //        tenantId,
//       //         leaveTypeId:leaveTypeId,
//       //         employeeId,
//       //         year
//       //    }
//       //     })
//       return Helper.response(
//         true,
//         "Leave updated successfully.",
//         existingLeave,
//         res,
//         200
//       );
//     }
//     return Helper.response(false, "Failed to create leave.", [], res, 400);
//   } catch (error) {
//     console.error("Error creating leaves:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

const { fn, literal, where } = require("sequelize");
const comp_off = require("../../models/comp_off");
const attendance = require("../../models/attendance");

exports.getAppliedLeaves = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const branchId = req.users?.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  try {
    let whereClause = { tenantId, branchId };

    let { emp_id, leave_type_id, year, month, status, todayActive, emergencyOnly } = req.body;

    if (
      emp_id &&
      emp_id !== "All" &&
      emp_id !== "null" &&
      emp_id !== "undefined"
    ) {
      whereClause.employeeId = emp_id;
    }

    if (
      leave_type_id &&
      leave_type_id !== "All" &&
      leave_type_id !== "null" &&
      leave_type_id !== "undefined"
    ) {
      whereClause.leaveTypeId = leave_type_id;
    }

    if (todayActive) {
      // Show only leaves that span today (fromDate <= today <= toDate), pending or approved
      const today = moment().format("YYYY-MM-DD");
      whereClause.fromDate = { [Op.lte]: today };
      whereClause.toDate = { [Op.gte]: today };
      whereClause.status = { [Op.in]: ["pending", "approved"] };
    } else {
      // ng-select may send { value, label } object — normalize
      if (year && typeof year === "object") year = year.value ?? year.label;
      if (month && typeof month === "object") month = month.value ?? month.label;

      const isBlank = (v) =>
        v == null ||
        v === "" ||
        v === undefined ||
        v === "All" ||
        v === "null" ||
        v === "undefined";

      const hasYear = !isBlank(year);
      const hasMonth = !isBlank(month);
      const hasEmp = !isBlank(emp_id) && emp_id !== "All";
      const hasLeaveType = !isBlank(leave_type_id);
      const hasStatus = !isBlank(status);
      const hasAnyUpperFilter = !!(hasEmp || hasLeaveType || hasStatus);

      const now = new Date();
      let filterYear = hasYear ? Number(year) : null;
      let filterMonth = hasMonth ? Number(month) : null;

      // All dropdowns empty → default current year + current month (not all months)
      if (!hasYear && !hasMonth && !hasAnyUpperFilter) {
        filterYear = now.getFullYear();
        filterMonth = now.getMonth() + 1;
      } else if (hasMonth && !hasYear) {
        // Month only → assume current year
        filterYear = now.getFullYear();
      }

      const dateAnd = [];
      if (filterYear && filterMonth) {
        const start = moment({
          year: filterYear,
          month: filterMonth - 1,
          day: 1,
        }).format("YYYY-MM-DD");
        const end = moment({
          year: filterYear,
          month: filterMonth - 1,
          day: 1,
        })
          .endOf("month")
          .format("YYYY-MM-DD");
        // Leave overlaps selected month (fromDate in month OR spans into it)
        dateAnd.push({ fromDate: { [Op.lte]: end } });
        dateAnd.push({ toDate: { [Op.gte]: start } });
      } else if (filterYear && !filterMonth) {
        const start = moment({ year: filterYear, month: 0, day: 1 }).format(
          "YYYY-MM-DD",
        );
        const end = moment({ year: filterYear, month: 11, day: 31 }).format(
          "YYYY-MM-DD",
        );
        dateAnd.push({ fromDate: { [Op.lte]: end } });
        dateAnd.push({ toDate: { [Op.gte]: start } });
      }
      // else: upper filter set + year/month blank → all months (intentional)

      if (dateAnd.length) {
        whereClause[Op.and] = dateAnd;
      }

      if (hasStatus) {
        whereClause.status = status;
      }
    }

    let appliedLeaves = await leave_application.findAll({
      where: whereClause,
      order: [["appliedOn", "DESC"]],
      raw: true,
    });

    if (emergencyOnly) {
      const keywords = /urgent|emergency|serious|medical|health/i;
      appliedLeaves = appliedLeaves.filter((l) => keywords.test(String(l.reason || "")));
    }

    if (!appliedLeaves.length) {
      return Helper.response(false, "No applied leaves found", [], res, 404);
    }

    const employeeIds = [...new Set(appliedLeaves.map((a) => a.employeeId))];
    const leaveTypeIds = [...new Set(appliedLeaves.map((a) => a.leaveTypeId))];

    // Actor IDs (approver / rejector / canceller / self-decliner) — may be emp or admin user
    const actorIds = [
      ...new Set(
        appliedLeaves
          .flatMap((a) => [
            a.approverId,
            a.canceledId,
            a.recommendedId,
            a.updatedBy,
            a.createdBy,
          ])
          .filter(Boolean),
      ),
    ];

    const allPersonIds = [...new Set([...employeeIds, ...actorIds])];

    const employees = await empPersonal.findAll({
      where: { id: { [Op.in]: allPersonIds }, tenantId },
      attributes: ["id", "firstName", "lastName", "email"],
      raw: true,
    });

    const employeeMap = Object.fromEntries(employees.map((e) => [e.id, e]));

    const personName = (id) => {
      if (!id) return null;
      const e = employeeMap[id];
      if (e) {
        const n = `${e.firstName || ""} ${e.lastName || ""}`.trim();
        return n || null;
      }
      return null;
    };

    // Fallback: admin/hr users live in `user` table (not empPersonal)
    const missingActorIds = actorIds.filter((id) => !personName(id));
    let userNameMap = {};
    if (missingActorIds.length) {
      const User = require("../../models/users");
      const users = await User.findAll({
        where: { id: { [Op.in]: missingActorIds }, tenantId },
        attributes: ["id", "name"],
        raw: true,
      });
      userNameMap = Object.fromEntries(
        users.map((u) => [u.id, (u.name || "").trim() || null]),
      );
    }

    const resolveName = (id) => personName(id) || userNameMap[id] || null;

    const leaveTypes = await leaveMaster.findAll({
      where: { id: { [Op.in]: leaveTypeIds }, branchId },
      raw: true,
    });

    const leaveTypeMap = Object.fromEntries(leaveTypes.map((l) => [l.id, l]));

    const final = appliedLeaves.map((r) => {
      const recommendedByName = resolveName(r.recommendedId);
      const approvedByName =
        r.status === "approved" ? resolveName(r.approverId) : null;
      const rejectedByName =
        r.status === "rejected"
          ? resolveName(r.canceledId) || resolveName(r.updatedBy)
          : null;
      // Cancelled By: same actor as reject (canceledId) when leave was rejected/cancelled by admin
      const cancelledByName =
        r.status === "rejected"
          ? resolveName(r.canceledId) || resolveName(r.updatedBy)
          : null;
      const selfDeclinedByName =
        r.status === "self_declined"
          ? resolveName(r.canceledId) ||
            resolveName(r.updatedBy) ||
            resolveName(r.employeeId)
          : null;

      return {
        ...r,
        employeeName:
          `${employeeMap[r.employeeId]?.firstName || ""} ${employeeMap[r.employeeId]?.lastName || ""}`.trim(),
        employeeEmail: employeeMap[r.employeeId]?.email || null,
        leaveName: leaveTypeMap[r.leaveTypeId]?.leaveName || null,
        leaveCode: leaveTypeMap[r.leaveTypeId]?.leaveCode || null,
        recommendedByName,
        approvedByName,
        rejectedByName,
        cancelledByName,
        selfDeclinedByName,
        duration_type_name:
          r.duration_type === "full"
            ? "Full Day"
            : r.duration_type === "first_half"
              ? "First Half"
              : "Second Half",
        to_duration_type_name:
          r.to_duration_type === "full"
            ? "Full Day"
            : r.to_duration_type === "first_half"
              ? "First Half"
              : r.to_duration_type === "second_half"
                ? "Second Half"
                : r.duration_type === "full"
                  ? "Full Day"
                  : r.duration_type === "first_half"
                    ? "First Half"
                    : "Second Half",
      };
    });

    return Helper.response(true, "Applied leaves fetched", final, res, 200);
  } catch (error) {
    console.error(error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

/** Recalculate leave days from dates + half-day flags (same rules as apply / app API). */
function calcAppliedLeaveDays(fromDate, toDate, duration_type, to_duration_type) {
  const startIso = fromDate || toDate;
  const endIso = toDate || fromDate;
  if (!startIso || !endIso) return 0;
  let days = moment(endIso).diff(moment(startIso), "days") + 1;
  const fromDur = duration_type || "full";
  const toDur = to_duration_type || fromDur;
  if (startIso === endIso) {
    return fromDur === "full" ? 1 : 0.5;
  }
  if (fromDur === "first_half" || fromDur === "second_half") days -= 0.5;
  if (toDur === "first_half" || toDur === "second_half") days -= 0.5;
  return Math.max(0, days);
}

/**
 * Edit an applied leave (dates / duration / type / reason).
 * Writes LEAVE_EDIT audit with oldValue + newValue.
 */
exports.updateAppliedLeave = async (req, res) => {
  const {
    id,
    employeeId,
    leaveTypeId,
    fromDate,
    toDate,
    reason,
    status,
    duration_type = "full",
    to_duration_type = "full",
  } = req.body;

  const tenantId = req.users?.tenantId;
  const branchId = req.users && req.users.branchId;
  const updatedBy = req.users?.id;

  if (!id || !employeeId || !leaveTypeId || !tenantId) {
    return Helper.response(false, "Required fields missing", [], res, 200);
  }
  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  if (!fromDate || !toDate) {
    return Helper.response(false, "Leave From and Leave To are required", [], res, 200);
  }
  if (moment(toDate).isBefore(moment(fromDate), "day")) {
    return Helper.response(false, "Leave To cannot be before Leave From", [], res, 200);
  }

  const allowedStatuses = [
    "pending",
    "recommended",
    "approved",
    "rejected",
    "self_declined",
    "escalate",
  ];
  const nextStatus = String(status || "").toLowerCase();
  if (status && !allowedStatuses.includes(nextStatus)) {
    return Helper.response(false, "Invalid leave status", [], res, 200);
  }

  try {
    const existingLeave = await leave_application.findOne({
      where: { id, tenantId, branchId },
    });
    if (!existingLeave) {
      return Helper.response(false, "Leave application not found", [], res, 200);
    }

    const currentStatus = String(existingLeave.status || "").toLowerCase();

    const leaveType = await leaveMaster.findOne({
      where: { id: leaveTypeId, tenantId, branchId },
      raw: true,
    });
    if (!leaveType) {
      return Helper.response(false, "Invalid leave type for this branch", [], res, 200);
    }

    let fromDur = duration_type || "full";
    let toDur = to_duration_type || fromDur;
    if (fromDate === toDate) {
      toDur = fromDur;
    }

    const days = calcAppliedLeaveDays(fromDate, toDate, fromDur, toDur);
    const oldLeave = toPlain(existingLeave);

    existingLeave.employeeId = employeeId;
    existingLeave.leaveTypeId = leaveTypeId;
    existingLeave.fromDate = fromDate;
    existingLeave.toDate = toDate;
    existingLeave.duration_type = fromDur;
    existingLeave.to_duration_type = toDur;
    existingLeave.days = days;
    existingLeave.reason = reason || null;
    existingLeave.updatedBy = updatedBy;

    if (nextStatus) {
      existingLeave.status = nextStatus;
      if (nextStatus === "approved") {
        existingLeave.approverId = updatedBy;
      }
      if (nextStatus === "rejected" || nextStatus === "self_declined") {
        existingLeave.canceledId = updatedBy;
      }
      if (nextStatus === "recommended") {
        existingLeave.recommendedId = updatedBy;
      }
    }

    await existingLeave.save();

    const statusNote =
      nextStatus && nextStatus !== currentStatus
        ? `, status ${currentStatus} → ${nextStatus}`
        : "";

    await writeAudit({
      req,
      actionType: "LEAVE_EDIT",
      referenceId: existingLeave.id,
      employeeId: existingLeave.employeeId,
      oldValue: oldLeave,
      newValue: existingLeave,
      remarks: `Leave edited (${leaveType.leaveName}/${leaveType.leaveCode}) — ${days} day(s)${statusNote}`,
    });

    return Helper.response(
      true,
      "Leave updated successfully.",
      existingLeave,
      res,
      200,
    );
  } catch (error) {
    console.error("Error updating applied leave:", error);
    return Helper.response(false, error?.message || "Failed to update leave", [], res, 500);
  }
};

exports.updatedApplyLeaveStatus = async (req, res) => {
  let { id, status, reason } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  try {
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    const existingLeave = await leave_application.findOne({
      where: { id, branchId },
    });
    const oldLeave = toPlain(existingLeave);
    let { employeeId, leaveTypeId, days, appliedOn } = existingLeave;
    const year = new Date(appliedOn).getFullYear();
    const leaveBalances = await leave_balance.findOne({
      where: {
        tenantId,
        branchId,
        leaveTypeId: leaveTypeId,
        employeeId: employeeId,
        year,
      },
    });
    // if (!leaveBalances) {
    //   return Helper.response(false, "Assigned Leave First", [], res, 400);
    // }

    existingLeave.status = status;
    existingLeave.reason = reason || null;
    existingLeave.updatedBy = req.users && req.users.id;

    if (status == "approved") {
      existingLeave.approverId = req.users && req.users.id;
    }
    if (status == "rejected" || status == "self_declined") {
      existingLeave.canceledId = req.users && req.users.id;
    }
    if (status == "recommended") {
      existingLeave.recommendedId = req.users && req.users.id;
    }

    if (!branchId || branchId == "null") {
      existingLeave.branchId = branchId;
    }
    // if(req.users.role=='manager'){
    //  existingLeave.approverId = req.users && req.users.id;
    // }else{

    // }

    if (await existingLeave.save()) {
      await writeAudit({
        req,
        actionType: "LEAVE_UPDATE",
        referenceId: existingLeave.id,
        employeeId: existingLeave.employeeId,
        oldValue: oldLeave,
        newValue: existingLeave,
        remarks: `Leave ${status}`,
      });
      return Helper.response(
        true,
        "Leave updated successfully.",
        existingLeave,
        res,
        200,
      );
    }
    return Helper.response(false, "Failed to create leave.", [], res, 400);
  } catch (error) {
    console.error("Error creating leaves:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

// exports.updatedApplyLeaveStatus = async (req, res) => {
//     const { id, employeeId, leaveTypeId, status, reason, days, appliedOn } = req.body
//     const tenantId = req.users && req.users.tenantId;
//     try {
//         const year = new Date(appliedOn).getFullYear();
//         const leaveBalance = await leave_balance.findOne({
//             where: {
//                 tenantId,
//                 leaveTypeId: leaveTypeId,
//                 employeeId,
//                 year
//             }
//         })
//         if (!leaveBalance) {
//             return Helper.response(false, "Assigned Leave First", [], res, 400);
//         }
//         const existingLeave = await leave_application.findOne({ where: { id } })

//         existingLeave.status = status
//         existingLeave.reason = reason
//         existingLeave.updatedBy = req.users && req.users.id
//         existingLeave.approverId = req.users && req.users.id

//         let remainingLeaves
//         if (await existingLeave.save()) {
//             if (leaveBalance.remainingLeaves < Number(days)) {
//                 remainingLeaves = 0
//             } else {
//                 remainingLeaves = leaveBalance.remainingLeaves - Number(days)
//             }

//             const updateleavebalance = await leave_balance.update({
//                 usedLeaves: days,
//                 remainingLeaves,
//                 updatedBy: req.users?.id
//             }, {
//                 where: {
//                     tenantId,
//                     leaveTypeId: leaveTypeId,
//                     employeeId,
//                     year
//                 }
//             })
//             return Helper.response(true, "Leave updated successfully.", existingLeave, res, 200);
//         }
//         return Helper.response(false, "Failed to create leave.", [], res, 400);
//     } catch (error) {
//         console.error("Error creating leaves:", error);
//         return Helper.response(false, error?.message, [], res, 500);
//     }
// }

exports.generateCompOffLeave = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const userId = req.users?.id;
  const branchId = req.users?.branchId;

  const weekendAttendance = Array.isArray(req.body)
    ? req.body
    : [];

  if (!tenantId || !branchId) {
    return Helper.response(false, "Invalid user data", [], res, 400);
  }

  if (!weekendAttendance.length) {
    return Helper.response(false, "No data found", [], res, 200);
  }

  const t = await sequelize.transaction();

  try {
    const compoffLeave = await leaveMaster.findOne({
      where: {
        tenantId,
        branchId,
        leaveCode: "002", // Your compoff code
      },
      transaction: t,
    });

    if (!compoffLeave) {
      throw new Error("COMPOFF leave type not found");
    }

    const leaveTypeId = compoffLeave.id;

    let createdCount = 0;
    const createdCompOffs = [];

    for (const item of weekendAttendance) {
      if (!item.employeeId || !item.date) continue;

      const year = moment(item.date).year();
      const month = moment(item.date).month() + 1;

      const existingCompOff = await comp_off.findOne({
        where: {
          employeeId: item.employeeId,
          attendanceId: item.id,
          tenantId,
           branchId
        },
        transaction: t,
      });

      if (existingCompOff) continue;

      const createdCompOff = await comp_off.create(
        {
          employeeId: item.employeeId,
          attendanceId: item.id,
          earnedDate: item.date,
          expiryDate: moment(item.date)
            .add(60, "days")
            .format("YYYY-MM-DD"),
          totalDays: 1,
          remainingDays: 1,
          tenantId,
          branchId
        },
        { transaction: t }
      );

      let balance = await leave_balance.findOne({
        where: {
          employeeId: item.employeeId,
          leaveTypeId,
          year,
          month,
          tenantId,
          branchId,
        },
        transaction: t,
      });

      if (balance) {
        balance.totalAssigned =
          Number(balance.totalAssigned) + 1;

        balance.remainingLeaves =
          Number(balance.remainingLeaves) + 1;

        await balance.save({ transaction: t });
      } else {
        await leave_balance.create(
          {
            employeeId: item.employeeId,
            branchId,
            leaveTypeId,
            year,
            month,
            totalAssigned: 1,
            usedLeaves: 0,
            carryForwarded: 0,
            remainingLeaves: 1,
            tenantId,
            createdBy: userId,
          },
          { transaction: t }
        );
      }

      await attendance.update(
        {
          is_comp_off_approve: true,
          updatedBy: userId,
        },
        {
          where: {
            id: item.id, 
            employeeId: item.employeeId,
            tenantId,
            branchId,
          },
          transaction: t,
        }
      );

      createdCompOffs.push(createdCompOff);
      createdCount++;
    }

    await t.commit();

    for (const createdCompOff of createdCompOffs) {
      await writeAudit({
        req,
        actionType: "COMP_OFF_CREATE",
        referenceId: createdCompOff.id,
        employeeId: createdCompOff.employeeId,
        oldValue: null,
        newValue: createdCompOff,
        remarks: `Comp-off generated from weekend attendance for ${createdCompOff.earnedDate}`,
      });
    }

    return Helper.response(
      true,
      `${createdCount} CompOff generated successfully`,
      [],
      res,
      200
    );
  } catch (error) {
    await t.rollback();
    console.log("CompOff Error:", error);

    return Helper.response(false, error.message, [], res, 500);
  }
};

exports.approveCompOffLeave = async (req, res) => {

  const tenantId = req.users?.tenantId;
  const userId = req.users?.id;
  const branchId = req.users?.branchId;

  const weekendAttendance = Array.isArray(req.body) ? req.body : [];

  if (!tenantId || !branchId) {
    return Helper.response(false, "Invalid user data", [], res, 400);
  }

  if (!weekendAttendance.length) {
    return Helper.response(false, "No data found", [], res, 200);
  }

  const t = await sequelize.transaction();

  try {

    const compoffLeave = await leaveMaster.findOne({
      where: {
        tenantId,
        branchId,
        leaveCode: "002"
      },
      transaction: t
    });

    if (!compoffLeave) {
      throw new Error("COMPOFF leave type not found");
    }

    const leaveTypeId = compoffLeave.id;

    let createdCount = 0;
    const auditEntries = [];

   for (const item of weekendAttendance) {

  if (!item.employeeId || !item.earnedDate) continue;

  const year = moment(item.earnedDate).year();
  const month = moment(item.earnedDate).month() + 1;

  let compOff = await comp_off.findOne({
    where: {
      id: item.id,   // ✅ correct lookup
      tenantId,
      branchId
    },
    transaction: t
  });

  if (!compOff) continue;

  // ✅ prevent double approval
  if (compOff.approval_status == "approved") continue;

  const oldCompOff = toPlain(compOff);

  await compOff.update({
    approval_status: "approved",
    updatedBy: userId
  }, { transaction: t });

  auditEntries.push({ oldCompOff, compOff });

  // ✅ UPDATE LEAVE BALANCE
  let balance = await leave_balance.findOne({
    where: {
      employeeId: item.employeeId,
      leaveTypeId,
      year,
      tenantId,
      branchId
    },
    transaction: t
  });

  if (balance) {

    await balance.update({
      totalAssigned: Number(balance.totalAssigned) + 1,
      remainingLeaves: Number(balance.remainingLeaves) + 1
    }, { transaction: t });

  } else {

    await leave_balance.create({
      employeeId: item.employeeId,
      branchId,
      leaveTypeId,
      year,
      month,
      totalAssigned: 1,
      usedLeaves: 0,
      carryForwarded: 0,
      remainingLeaves: 1,
      tenantId,
      createdBy: userId
    }, { transaction: t });

  }

}

    await t.commit();

    for (const { oldCompOff, compOff } of auditEntries) {
      await writeAudit({
        req,
        actionType: "COMP_OFF_APPROVE",
        referenceId: compOff.id,
        employeeId: compOff.employeeId,
        oldValue: oldCompOff,
        newValue: compOff,
        remarks: `Comp-off approved for ${compOff.earnedDate}`,
      });
    }

    return Helper.response(
      true,
      `${createdCount} CompOff processed successfully`,
      [],
      res,
      200
    );

  } catch (error) {

    await t.rollback();
    console.log("CompOff Error:", error);

    return Helper.response(false, error.message, [], res, 500);
  }
};

exports.getLeaveCreditSetting = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    const branchId = req.users && req.users.branchId;
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, "tenantId is required!", {}, res, 200);
    }

    const settings = await loadLeaveCreditSettings(tenantId, branchId);
    return Helper.response(true, "Leave credit setting fetched.", settings, res, 200);
  } catch (error) {
    console.error("Error fetching leave credit setting:", error);
    return Helper.response(false, error.message, {}, res, 500);
  }
};

exports.saveLeaveCreditSetting = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    const branchId = req.users && req.users.branchId;
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, "tenantId is required!", {}, res, 200);
    }

    const settings = normalizeLeaveCreditSettings(req.body || {});
    if (
      settings.fullCredit < 0 ||
      settings.halfCredit < 0 ||
      settings.probationMonthlyCredit < 0 ||
      settings.postProbationCredit < 0
    ) {
      return Helper.response(false, "Leave credit cannot be negative.", {}, res, 200);
    }

    const [row, created] = await leaveCreditSetting.findOrCreate({
      where: { tenantId, branchId },
      defaults: {
        ...settings,
        tenantId,
        branchId,
        createdBy: req.users?.id || null,
        updatedBy: req.users?.id || null,
      },
    });

    if (!created) {
      await row.update({
        ...settings,
        updatedBy: req.users?.id || null,
      });
    }

    return Helper.response(true, "Leave credit setting saved.", settings, res, 200);
  } catch (error) {
    console.error("Error saving leave credit setting:", error);
    return Helper.response(false, error.message, {}, res, 500);
  }
};