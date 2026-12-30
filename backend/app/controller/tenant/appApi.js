const Helper = require("../../helper/helper");
const WeekOff = require("../../helper/weekOff");
const attendance = require("../../models/attendance");
const Department = require("../../models/department");
const Designation = require("../../models/designation");
const empPersonal = require("../../models/empPersonal");
const LetterData = require("../../models/letter_data");
const Tenant = require("../../models/tenant");
const BankAccount = require("../../models/bankAccnt");
const State = require("../../models/state");
const Country = require("../../models/country");
const EmploymentType = require("../../models/employmentType");
const City = require("../../models/city");
const LeaveBalance = require("../../models/leaveBalance");
const leaveMaster = require("../../models/leaveMaster");
const leave_application = require("../../models/leave_application");
const Shift = require("../../models/shift");
const attendanceSetting = require("../../models/attendanceSetting");
// const { Op, fn, col } = require("sequelize");
const { Op, fn, col, where, literal } = require("sequelize");
const moment = require("moment");
const holiday = require("../../models/holiday");
const HolidayType = require("../../models/HolidayType");
const Basic = require("../../models/basic");
const Allowance = require("../../models/allowance");
const deduction = require("../../models/deductions");
const bill_info = require("../../models/bill_info");
const bills = require("../../models/bill");
const base_url = process.env.BASE_URL;
const sequelize = require("../../connection/connection");
const { v4: uuidv4 } = require("uuid");
const notification_reads = require("../../models/notification_reads");
const PdfPrinter = require("pdfmake");
const dayMap = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

const path = require("path");

// Fonts for pdfmake
const fonts = {
  Roboto: {
    normal: "Helvetica",
    bold: "Helvetica-Bold",
    italics: "Helvetica-Oblique",
    bolditalics: "Helvetica-BoldOblique",
  },
};

const printer = new PdfPrinter(fonts);
const fs = require("fs");
const {
  resolveProfileImagePath,
  mirrorProfileImageToUpload,
  renameProfileImageToEmpId,
  unlinkProfileImage,
} = require("../../helper/faceData");
const leave_balance = require("../../models/leaveBalance");

const AttendanceRegularization = require("../../models/attendance_regularization");
const { alignShiftCheckout } = require("../../helper/shiftCheckout");
const auditLogHelper = require("../../helper/auditLog");
const writeAudit = auditLogHelper.writeAudit;
const toPlain =
  typeof auditLogHelper.toPlain === "function"
    ? auditLogHelper.toPlain
    : function toPlainFallback(data) {
        if (!data) return null;
        if (typeof data.toJSON === "function") return data.toJSON();
        if (typeof data.get === "function") return data.get({ plain: true });
        try {
          return JSON.parse(JSON.stringify(data));
        } catch {
          return data;
        }
      };
const { ReimbursementFile } = require("../../models/associations");
const reimbursement = require("../../models/reimbursement");
const { isWorkflowClaim } = require("../../helper/expense");
const branch = require("../../models/branch");
const comp_off = require("../../models/comp_off");
// const branch = require("../../models/branch");

// exports.getDailyAttendance = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const employeeId = req.users?.id;
//   const reportingPersonId = req.users?.reportingPersonId;

//   if (!tenantId || !employeeId) {
//     return Helper.response(false, "User Not Found", [], res, 404);
//   }

//   try {
//     const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD

//     // Fetch today's attendance
//     let dailyAttendance = await attendance.findOne({
//       where: {
//         employeeId,
//         tenantId,
//         date: { [Op.eq]: today },
//       },
//       raw: true,
//     });

//     // Fetch reporting person + department + designation in parallel
//     const reportingPersonDetail = await empPersonal.findOne({
//       where: { id: reportingPersonId },
//       raw: true,
//     });

//     if (reportingPersonDetail) {
//       const [department, designation] = await Promise.all([
//         Department.findOne({
//           where: { id: reportingPersonDetail.departmentId, status: "active" },
//         }),
//         Designation.findOne({
//           where: { id: reportingPersonDetail.designationId, status: "active" },
//         }),
//       ]);
//       reportingPersonDetail["department"] = department?.name;
//       reportingPersonDetail["designation"] = designation?.name;
//       // reportingPersonDetail.setDataValue("department", department?.name);
//       // reportingPersonDetail.setDataValue("designation", designation?.name);
//     }
//     // if (!dailyAttendance) {
//     //   return Helper.response(
//     //     false,
//     //     "Attendance Record Not Found",
//     //     [],
//     //     res,
//     //     404
//     //   );
//     // }

//     console.log(dailyAttendance, "daily attendance");

//     //  if(dailyAttendance&&dailyAttendance.length>0){
//     //  }

//     if (!dailyAttendance) {
//         dailyAttendance={
//          "id": null,
//         "tenantId": tenantId,
//         "employeeId": employeeId,

//         "date": today,
//         "check_in_time": 0,
//         "check_out_time": 0,
//         "is_present": null,
//         "createdBy": null,
//         "updatedBy": null
//       }
//       dailyAttendance.reportingPersonDetail =  reportingPersonDetail ;
//     } else {
//       // enrich with reporting person
//       dailyAttendance.reportingPersonDetail = reportingPersonDetail
//         ? reportingPersonDetail
//         : null;
//     }
//     //  dailyAttendance.reportingPersonDetail = reportingPersonDetail? reportingPersonDetail: null;

//     return Helper.response(
//       true,
//       "Record Found Successfully!",
//       dailyAttendance,
//       res,
//       200
//     );
//   } catch (error) {
//     console.error("Error fetching date-wise attendance:", error);
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

// exports.upcomingLeave = async (req, res) => {
//   const { date } = req.body;
//   const tenantId = req.users && req.users.tenantId;
//   const emp_id = req.users?.id;
//   if (!tenantId) {
//     return Helper.response(false, "Tenant Not Found", [], res, 200);
//   }
//   if (!date) {
//     return Helper.response(
//       false,
//       "month, and year are required.",
//       [],
//       res,
//       200
//     );
//   }

//   try {
//     const leaveData = await leave_application.findAll({
//       where: {
//         fromDate: {
//           [Op.gt]: date,
//         },
//         employeeId:emp_id,
//         tenantId
//       },
//       raw: true,
//       order: [["createdAt", "desc"]],
//     });

//     if (leaveData.length == 0) {
//       return Helper.response(false, "No Data Found", [], res, 200);
//     }

//     const data = await Promise.all(
//       leaveData.map(async (item) => {
//         const empdata = await empPersonal.findOne({
//           where: {
//             id: item?.approverId,
//           },
//         });
//         const leavetype = await leaveMaster.findOne({
//           where: {
//             id: item?.leaveTypeId,
//           },
//         });
//         return {
//           ...item,
//           approvedBy: `${empdata?.firstName} ${empdata?.lastName}`,
//           leaveType: leavetype?.leaveName,
//         };
//       })
//     );

//     return Helper.response(true, "Record Found Successfully!", data, res, 200);
//   } catch (error) {
//     console.error("Error updating attendance settings:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

const clockMinutes = (raw) => {
  if (raw == null || raw === "") return null;
  const text = raw instanceof Date ? moment(raw).format("HH:mm:ss") : String(raw).trim();
  const ampm = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])$/);
  let hours;
  let minutes;
  if (ampm) {
    hours = parseInt(ampm[1], 10);
    minutes = parseInt(ampm[2], 10);
    if (ampm[4].toUpperCase() === "PM" && hours < 12) hours += 12;
    if (ampm[4].toUpperCase() === "AM" && hours === 12) hours = 0;
  } else {
    const hm = text.match(/(\d{1,2}):(\d{2})/);
    if (!hm) return null;
    hours = parseInt(hm[1], 10);
    minutes = parseInt(hm[2], 10);
  }
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
};

const isRealPunch = (raw) => {
  if (raw == null) return false;
  const text = String(raw).trim();
  if (!text || text === "0" || text === "WEEK_OFF" || text === "WO" || /\bnull\b/i.test(text)) {
    return false;
  }
  return true;
};

const clockOnDate = (dayStr, raw) => {
  const mins = clockMinutes(raw);
  if (mins == null || !dayStr) return null;
  const hh = String(Math.floor(mins / 60)).padStart(2, "0");
  const mm = String(mins % 60).padStart(2, "0");
  const parsed = moment(`${dayStr} ${hh}:${mm}:00`, "YYYY-MM-DD HH:mm:ss", true);
  return parsed.isValid() ? parsed : null;
};

const parsePunchMoment = (raw) => {
  if (!isRealPunch(raw)) return null;
  const s = String(raw).trim();
  const strict = moment(
    s,
    ["YYYY-MM-DD HH:mm:ss", "YYYY-MM-DD HH:mm", "YYYY-MM-DDTHH:mm:ss", moment.ISO_8601],
    true,
  );
  if (strict.isValid()) return strict;
  const loose = moment(s);
  return loose.isValid() ? loose : null;
};

// Afternoon / Night: checkout saved as 00:00 on the same attendance date
// is the next-day end, not the morning before check-in.
const alignOvernightCheckout = (checkIn, checkOut, shiftStart, shiftEnd) => {
  if (!checkIn?.isValid?.() || !checkOut?.isValid?.() || !shiftStart?.isValid?.() || !shiftEnd?.isValid?.()) {
    return checkOut;
  }
  const startMin = shiftStart.hours() * 60 + shiftStart.minutes();
  const endMin = shiftEnd.hours() * 60 + shiftEnd.minutes();
  const overnight = endMin <= startMin;
  if (overnight && !checkOut.isAfter(checkIn)) {
    return checkOut.clone().add(1, "day");
  }
  return checkOut;
};

// Overnight shift (Afternoon / Night): for 30 minutes after shift end, the
// previous date is still the open punch. Day / General shifts are unchanged.
const OVERNIGHT_OUT_GRACE_MIN = 30;

const openOvernightAttendance = async ({
  tenantId,
  branchId,
  employeeId,
  shiftName,
  now,
}) => {
  const nowMin = now.hours() * 60 + now.minutes();
  const yesterday = now.clone().subtract(1, "day");
  let shift = shiftName;
  if (!shift) {
    const emp = await empPersonal.findOne({
      where: { id: employeeId, tenantId },
      attributes: ["shift_id"],
      raw: true,
    });
    shift = emp?.shift_id;
  }
  if (!shift) return null;

  const shiftRow = await Shift.findOne({
    where: {
      tenantId,
      branchId,
      shift,
      day_of_week: yesterday.format("dddd"),
      status: "active",
      is_week_off: false,
    },
    raw: true,
  });
  if (!shiftRow) return null;

  const startMin = clockMinutes(shiftRow.startTime);
  const endMin = clockMinutes(shiftRow.endTime);
  // End after start means the shift finishes the same calendar day.
  if (startMin == null || endMin == null || endMin > startMin) return null;
  if (nowMin > endMin + OVERNIGHT_OUT_GRACE_MIN) return null;

  const prev = await attendance.findOne({
    where: {
      tenantId,
      branchId,
      employeeId,
      date: yesterday.format("YYYY-MM-DD"),
    },
    raw: true,
  });
  if (!prev || !isRealPunch(prev.check_in_time) || isRealPunch(prev.check_out_time)) {
    return null;
  }
  return prev;
};

exports.getDailyAttendance = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const employeeId = req.users?.id;
  const reportingPersonId = req.users?.reportingPersonId;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  if (!tenantId || !employeeId) {
    return Helper.response(false, "User Not Found", [], res, 404);
  }

  try {
    const currentDate = moment();
    const today = currentDate.format("YYYY-MM-DD");
    const dayName = currentDate.format("dddd");

    // Fetch today's attendance
    let dailyAttendance = await attendance.findOne({
      where: {
        employeeId,
        tenantId,
        branchId,
        date: today,
      },
      raw: true,
    });

    // Afternoon / Night: until 30 minutes after shift end, keep yesterday's
    // open punch so Check out still shows. Today already open, or a same-day
    // shift, stays on today's row.
    let activeDate = today;
    let activeDayName = dayName;
    const todayHasCheckIn =
      dailyAttendance && isRealPunch(dailyAttendance.check_in_time);
    if (!todayHasCheckIn) {
      const prevOpen = await openOvernightAttendance({
        tenantId,
        branchId,
        employeeId,
        shiftName: req.users?.shift_id,
        now: currentDate,
      });
      if (prevOpen) {
        dailyAttendance = prevOpen;
        activeDate = moment(prevOpen.date).format("YYYY-MM-DD");
        activeDayName = moment(activeDate, "YYYY-MM-DD").format("dddd");
      }
    }

    // Fetch attendance settings and reporting person details
    const [AttendanceSettings, reportingPersonDetail] = await Promise.all([
      attendanceSetting.findOne({ where: { branchId, tenantId }, raw: true }),
      empPersonal.findOne({
        where: { branchId, id: reportingPersonId },
        raw: true,
      }),
    ]);

    // Enrich reporting person with department & designation
    if (reportingPersonDetail) {
      const [department, designation] = await Promise.all([
        Department.findOne({
          where: {
            branchId,
            id: reportingPersonDetail.departmentId,
            status: "active",
          },
          raw: true,
        }),
        Designation.findOne({
          where: {
            branchId,
            id: reportingPersonDetail.designationId,
            status: "active",
          },
          raw: true,
        }),
      ]);

      reportingPersonDetail.department = department?.name ?? null;
      reportingPersonDetail.designation = designation?.name ?? null;
    }

    if (!dailyAttendance) {
      const holidayData = await holiday.findOne({
        where: { branchId, date: today, tenantId, status: "active" },
        raw: true,
      });

      if (holidayData) {
        const holidayType = await HolidayType.findOne({
          where: { branchId, id: holidayData?.holiday_type },
          raw: true,
        });
        dailyAttendance = {
          id: null,
          tenantId,
          employeeId,
          date: today,
          status: "Holiday",
          name: holidayData?.holiday_name ?? "",
          holiday_type: holidayType?.name ?? "",
          check_in_time: null,
          check_out_time: null,
          leaveStatus: 0,
          image: holidayData?.image ?? "",
        };
      } else {
        const shiftData = await Shift.findOne({
          where: {
            branchId,
            tenantId,
            day_of_week: dayName,
            is_week_off: true,
            status: "inactive",
          },
          raw: true,
        });

        if (shiftData) {
          dailyAttendance = {
            id: null,
            tenantId,
            employeeId,
            date: today,
            status: "Week Off",
            check_in_time: null,
            check_out_time: null,
            leaveStatus: 0,
            image: "",
          };
        } else {
          const leaveData = await leave_application.findOne({
            where: {
              branchId,
              employeeId,
              tenantId,
              [Op.or]: [{ fromDate: today }, { toDate: today }],
              status: {
                [Op.ne]: "self_declined",
              },
            },
            raw: true,
          });

          if (leaveData) {
            if (leaveData?.duration_type == "first_half") {
              dailyAttendance = {
                id: null,
                tenantId,
                employeeId,
                date: today,
                status: "First Half",
                leaveStatus: leaveData?.duration_type ?? "",
                check_in_time: null,
                check_out_time: null,
                image: "",
              };
            } else if (leaveData?.duration_type == "second_half") {
              dailyAttendance = {
                id: null,
                tenantId,
                employeeId,
                date: today,
                status: "Second Half",
                leaveStatus: leaveData?.duration_type ?? "",
                check_in_time: null,
                check_out_time: null,
                image: "",
              };
            } else {
              dailyAttendance = {
                id: null,
                tenantId,
                employeeId,
                date: today,
                status: "On Leave",
                leaveStatus: leaveData?.duration_type ?? "",
                check_in_time: null,
                check_out_time: null,
                image: "",
              };
            }
          } else {
            dailyAttendance = {
              id: null,
              tenantId,
              employeeId,
              date: today,
              status: "Absent",
              check_in_time: null,
              check_out_time: null,
              leaveStatus: 0,
              image: "",
            };
          }
        }
      }
    } else {
      // Attendance found → evaluate Late / Half Day / On Time
      const shiftData = await Shift.findOne({
        where: {
          branchId,
          shift: req.users?.shift_id,
          tenantId,
          status: "active",
          day_of_week: activeDayName,
        },
        raw: true,
      });

      let status = "On Time";

      if (shiftData) {
        const shiftStart = moment(
          `${activeDate} ${shiftData.startTime}`,
          "YYYY-MM-DD HH:mm:ss",
        );
        const shiftEnd = moment(
          `${activeDate} ${shiftData.endTime}`,
          "YYYY-MM-DD HH:mm:ss",
        );

        if (shiftEnd.isBefore(shiftStart)) shiftEnd.add(1, "day");

        const checkInTime = moment(dailyAttendance.check_in_time);
        const checkOutTime = moment(dailyAttendance.check_out_time);
        const allowedTime = shiftStart
          .clone()
          .add(AttendanceSettings?.graceMinutes || 0, "minutes");

        if (checkInTime.isAfter(allowedTime)) {
          const minutesLate = checkInTime.diff(allowedTime, "minutes");
          if (minutesLate >= 60) {
            const hours = Math.floor(minutesLate / 60);
            const mins = minutesLate % 60;
            status = `Late by ${
              hours ? `${hours} hr${hours > 1 ? "s" : ""}` : ""
            } ${mins ? `${mins} min` : ""}`;
          } else {
            status = `Late by ${minutesLate} min`;
          }
        } else if (checkOutTime.isBefore(shiftEnd)) {
          status = "Half Day";
        } else {
          status = "On Time";
        }
      } else {
        status = "Absent";
      }

      dailyAttendance.status = status;
    }

    // Attach reporting person detail
    dailyAttendance.reportingPersonDetail = reportingPersonDetail || null;

    return Helper.response(
      true,
      "Record Found Successfully!",
      dailyAttendance,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching date-wise attendance:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

exports.upcomingLeave = async (req, res) => {
  const { date } = req.body;
  const tenantId = req.users?.tenantId;
  const userId = req.users?.id;
  const role = req.users?.role;
  const branchId = req.users && req.users.branchId;
  const accessibleBranchIds = Helper.getAccessibleBranchIds(req.users);
  const branchAccessRole = Helper.isBranchAccessRole(req.users);

  if (!branchAccessRole && (!branchId || branchId == "null")) {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  if (branchAccessRole && !accessibleBranchIds.length) {
    return Helper.response(false, "No branch access assigned", {}, res, 200);
  }

  if (!tenantId) {
    return Helper.response(false, "Tenant Not Found", [], res, 200);
  }

  if (!date) {
    return Helper.response(false, "Date is required.", [], res, 200);
  }

  try {
    let employeeIds = [];
    let leaveBranchFilter = branchId;

    // 👇 Role-based logic
    if (role == "teamLeader" || role == "project_manager") {
      // Team Leader: own + reportees
      const reportees = await empPersonal.findAll({
        where: {
          branchId,
          reportingPersonId: userId,
          tenantId,
          status: "active",
        },
        attributes: ["id"],
        raw: true,
      });

      employeeIds = reportees.map((r) => r.id);
      employeeIds.push(userId); // include self
    } else if (branchAccessRole) {
      // Director / manager with assigned branches: all employees in those branches
      const scoped = Helper.resolveBranchScope(
        req.body?.branchId || "All",
        accessibleBranchIds,
      );
      leaveBranchFilter = { [Op.in]: scoped };
      const branchEmps = await empPersonal.findAll({
        where: {
          tenantId,
          branchId: leaveBranchFilter,
          status: "active",
        },
        attributes: ["id"],
        raw: true,
      });
      employeeIds = [...new Set([...branchEmps.map((e) => e.id), userId])];
    } else if (role === "manager") {
      // Manager without branchIds: own + subordinates
      const subordinates = await Helper.getAllSubordinates(
        userId,
        branchId,
        tenantId,
      );
      employeeIds = [...subordinates, userId]; // include self
    } else {
      // Employee: only their own leaves
      employeeIds = [userId];
    }

    //  Fetch upcoming leaves
    const leaveData = await leave_application.findAll({
      where: {
        branchId: leaveBranchFilter,
        fromDate: { [Op.gt]: date },
        employeeId: { [Op.in]: employeeIds },
        tenantId,
      },
      raw: true,
      order: [["createdAt", "desc"]],
    });

    if (!leaveData.length) {
      return Helper.response(false, "No Data Found", [], res, 200);
    }

    // 👇 Add employee name, approver & leave type info
    const data = await Promise.all(
      leaveData.map(async (item) => {
        const [employee, approver, leaveType] = await Promise.all([
          empPersonal.findOne({
            where: { id: item.employeeId },
            attributes: ["firstName", "lastName"],
            raw: true,
          }),
          empPersonal.findOne({
            where: { id: item.approverId },
            attributes: ["firstName", "lastName"],
            raw: true,
          }),
          leaveMaster.findOne({
            where: { id: item.leaveTypeId, tenantId },
            attributes: ["leaveName"],
            raw: true,
          }),
        ]);

        return {
          ...item,
          employeeName: employee
            ? `${employee.firstName} ${employee.lastName}`.trim()
            : null,
          approvedBy: approver
            ? `${approver.firstName} ${approver.lastName}`
            : null,
          leaveType: leaveType?.leaveName || null,
        };
      }),
    );

    return Helper.response(true, "Record Found Successfully!", data, res, 200);
  } catch (error) {
    console.error("Error fetching upcoming leaves:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

/**
 * Day-status buckets for the Employee Portal cards + donut (one bucket per day).
 * Order: Week Off → Holiday → Leave → Absent → Half day → Late → On Time.
 * Present = on time + half day; Weekly Off card = week off + holiday.
 */
const attendanceStatusCategory = (status) => {
  const s = String(status || "").toLowerCase();
  if (s.includes("week off")) return "weekOff";
  if (s.includes("gazetted") || s.includes("holiday")) return "holiday";
  if (
    s.includes("leave - first half") ||
    s.includes("leave - second half") ||
    s.includes("leave - full day") ||
    s.includes("on leave") ||
    s.startsWith("leave") ||
    s.includes("first half") ||
    s.includes("second half")
  ) {
    return "leave";
  }
  if (s.includes("absent")) return "absent";
  if (s.includes("half day")) return "halfDay";
  if (s.includes("late")) return "late";
  if (s.includes("on time") || s === "present") return "onTime";
  return "other";
};

const buildAttendanceStatusCounts = (days) => {
  const acc = { onTime: 0, late: 0, absent: 0, weekOff: 0, holiday: 0, leave: 0, halfDay: 0, other: 0 };
  for (const d of days || []) acc[attendanceStatusCategory(d?.status)]++;
  const total = (days || []).length;
  const pct = (n) => (total ? Math.round((n / total) * 1000) / 10 : 0);
  const present = acc.onTime + acc.halfDay;
  const weekOff = acc.weekOff + acc.holiday;
  return {
    total,
    present,
    late: acc.late,
    absent: acc.absent,
    leave: acc.leave,
    weekOff,
    breakdown: acc, // raw buckets (holiday / halfDay are folded into the cards above)
    percent: {
      present: pct(present),
      absent: pct(acc.absent),
      late: pct(acc.late),
      leave: pct(acc.leave),
      weekOff: pct(weekOff),
    },
  };
};

exports.getAttendance = async (req, res) => {
  const { month, year } = req.body;
  const tenantId = req.users?.tenantId;
  const emp_id = req.users?.id;
  const shift_id = req.users?.shift_id;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  if (!month || !year) {
    return Helper.response(false, "Month and year are required.", [], res, 400);
  }

  try {
    const startDate = moment(
      `${year}-${String(month).padStart(2, "0")}-01`,
      "YYYY-MM-DD",
    );
    const endDate = startDate.clone().endOf("month");
    // const totalDays = endDate.date();/
    // Get today's date for comparison
    const today = moment();

    // Determine the last day to loop up to
    let loopEndDate = endDate;

    // If selected month and year are current, stop at today’s date
    if (startDate.isSame(today, "month") && startDate.isSame(today, "year")) {
      loopEndDate = today.clone();
    }

    const totalDays = loopEndDate.date();
    let shiftMap = await Shift.findAll({
      where: { tenantId, shift: shift_id, branchId },
      attributes: [
        "day_of_week",
        "is_week_off",
        "startTime",
        "endTime",
        "workingHours",
        "status",
      ],
      raw: true,
    });

    // Map day_of_week to number
    shiftMap.forEach((s) => {
      s.day_num =
        typeof s.day_of_week == "string"
          ? dayMap[s.day_of_week]
          : s.day_of_week;
    });

    const weekOffDays = shiftMap
      .filter((s) => s.is_week_off)
      .map((s) => s.day_num);

    const emp = await empPersonal.findOne({
      where: { id: emp_id, branchId },
      attributes: ["id", "firstName", "lastName", "week_off_days"],
      raw: true,
    });
    if (!emp) return Helper.response(false, "Employee not found", [], res, 404);

    // Employee-wise week off (fixed days + roster). No override => old logic.
    const weekOffRosterMap = await WeekOff.loadRosterMap({
      tenantId,
      employeeIds: [emp.id],
      from: startDate,
      to: endDate,
    });
    const hasEmpWeekOffConfig =
      WeekOff.hasFixedWeekOff(emp) || weekOffRosterMap.has(String(emp.id));
    const getEmpShiftForDate = (dateStr, dayNum) =>
      WeekOff.effectiveShiftRow({
        emp,
        date: dateStr,
        shiftRow: shiftMap.find((s) => s.day_num == dayNum),
        shiftRows: shiftMap,
        rosterMap: weekOffRosterMap,
      });
    const isEmpWeekOffDate = (dateStr, dayNum) =>
      WeekOff.hasOverride({ emp, date: dateStr, rosterMap: weekOffRosterMap })
        ? !!getEmpShiftForDate(dateStr, dayNum)?.is_week_off
        : weekOffDays.includes(dayNum);

    const fromStr = startDate.format("YYYY-MM-DD");
    const toStr = endDate.format("YYYY-MM-DD");
    const records = await attendance.findAll({
      where: {
        employeeId: emp_id,
        branchId,
        [Op.or]: [
          { date: { [Op.between]: [fromStr, toStr] } },
          {
            check_in_time: {
              [Op.between]: [
                startDate.format("YYYY-MM-DD 00:00:00"),
                endDate.format("YYYY-MM-DD 23:59:59"),
              ],
            },
          },
        ],
      },
      raw: true,
    });

    const AttendanceSettings = await attendanceSetting.findOne({
      where: { tenantId, branchId },
      raw: true,
    });

    // Restricted holidays need RH leave applied; gazetted holidays are free days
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
    const rhTypeIds = rhTypes.map((t) => String(t.id));

    const [holidaysInRange, leavesInRange] = await Promise.all([
      holiday.findAll({
        where: {
          tenantId,
          branchId,
          status: "active",
          date: { [Op.between]: [fromStr, toStr] },
        },
        raw: true,
      }),
      leave_application.findAll({
        where: {
          employeeId: emp_id,
          tenantId,
          branchId,
          fromDate: { [Op.lte]: toStr },
          toDate: { [Op.gte]: fromStr },
          status: { [Op.notIn]: ["rejected", "self_declined"] },
        },
        raw: true,
      }),
    ]);

    const gazettedHolidayMap = {};
    holidaysInRange.forEach((h) => {
      if (rhTypeIds.length && rhTypeIds.includes(String(h.holiday_type))) return;
      gazettedHolidayMap[moment(h.date).format("YYYY-MM-DD")] = h;
    });

    const leaveDurationForDay = (leave, dateStr) => {
      const from = moment(leave.fromDate).format("YYYY-MM-DD");
      const to = moment(leave.toDate || leave.fromDate).format("YYYY-MM-DD");
      const fromDur = leave.duration_type || "full";
      const toDur = leave.to_duration_type || fromDur;
      if (from === to) return fromDur;
      if (dateStr === from) return fromDur;
      if (dateStr === to) return toDur;
      return "full";
    };

    const leaveLabelForDuration = (duration) => {
      if (duration === "first_half") return "Leave - First Half";
      if (duration === "second_half") return "Leave - Second Half";
      return "Leave - Full Day";
    };

    const leaveForDate = (dateStr) => {
      const hits = (leavesInRange || []).filter((l) => {
        const from = moment(l.fromDate).format("YYYY-MM-DD");
        const to = moment(l.toDate || l.fromDate).format("YYYY-MM-DD");
        return from <= dateStr && to >= dateStr;
      });
      if (!hits.length) return null;
      // Prefer half-day leave when both halves exist on the same date
      const halves = hits.filter((l) => {
        const d = leaveDurationForDay(l, dateStr);
        return d === "first_half" || d === "second_half";
      });
      if (halves.length >= 2) {
        return { ...halves[0], _dayDuration: "full", _bothHalves: true };
      }
      const pick = hits[0];
      return { ...pick, _dayDuration: leaveDurationForDay(pick, dateStr) };
    };

    // Group attendance by day (prefer date column; skip week-off markers)
    const groupedRecords = {};
    records.forEach((r) => {
      const isWo =
        r.check_in_time === "WEEK_OFF" || r.check_in_time === "WO";
      let day = null;
      if (r.date) {
        const d = moment(r.date, "YYYY-MM-DD", true);
        if (d.isValid()) day = d.date();
      }
      if (!day && r.check_in_time && !isWo) {
        const parsed = parsePunchMoment(r.check_in_time);
        if (parsed) day = parsed.date();
      }
      if (!day) return;
      if (!groupedRecords[r.employeeId]) groupedRecords[r.employeeId] = {};
      const existing = groupedRecords[r.employeeId][day];
      // Prefer a real punch over a week-off marker if both exist
      if (
        existing &&
        isRealPunch(existing.checkIn) &&
        (isWo || !isRealPunch(r.check_in_time))
      ) {
        return;
      }
      groupedRecords[r.employeeId][day] = {
        checkIn: isWo ? null : r.check_in_time || null,
        checkOut: isWo ? null : r.check_out_time || null,
        isWeekOff: isWo,
      };
    });

    const finalResult = [];
    const recordMap = groupedRecords[emp.id] || {};
    let data = [];

    for (let i = 1; i <= totalDays; i++) {
      let HolidayData = null;
      const currentDate = moment(`${year}-${month}-${i}`, "YYYY-MM-DD");
      const dateStr = currentDate.format("YYYY-MM-DD");
      const dayNum = currentDate.day();
      const entry = recordMap[i];
      const leaveData = leaveForDate(dateStr);
      const leaveDuration = leaveData?._dayDuration || null;
      const leaveLabel = leaveDuration
        ? leaveData._bothHalves
          ? "Leave - Full Day"
          : leaveLabelForDuration(leaveDuration)
        : null;
      const isHalfLeave =
        leaveDuration === "first_half" || leaveDuration === "second_half";
      let status;

      HolidayData = gazettedHolidayMap[dateStr] || null;
      const hasPunch =
        entry &&
        !entry.isWeekOff &&
        (isRealPunch(entry.checkIn) || isRealPunch(entry.checkOut));

      // No real punch: Leave → Gazetted Holiday → Week Off → Absent
      if (!hasPunch) {
        if (leaveLabel) {
          status = leaveLabel;
        } else if (HolidayData) {
          status = "Gazetted Holiday";
        } else if (entry?.isWeekOff || isEmpWeekOffDate(dateStr, dayNum)) {
          status = "Week Off";
        } else {
          status = "Absent";
        }
      }
      // Real punch: shift-based status; half leave stays visible with attendance
      else if (shiftMap.length > 0) {
        const shiftForDay = getEmpShiftForDate(dateStr, dayNum);
        if (shiftForDay && !shiftForDay.is_week_off) {
          let shiftStart = (
            clockOnDate(dateStr, shiftForDay.startTime) ||
            moment(`${dateStr} ${shiftForDay.startTime}`, "YYYY-MM-DD HH:mm:ss")
          )
            .clone()
            .seconds(0)
            .milliseconds(0);
          let shiftEnd = (
            clockOnDate(dateStr, shiftForDay.endTime) ||
            moment(`${dateStr} ${shiftForDay.endTime}`, "YYYY-MM-DD HH:mm:ss")
          )
            .clone()
            .seconds(0)
            .milliseconds(0);

          if (shiftEnd.isBefore(shiftStart) || shiftEnd.isSame(shiftStart)) {
            shiftEnd.add(1, "day");
          }

          const checkInTime = parsePunchMoment(entry.checkIn)
            ?.clone()
            .seconds(0)
            .milliseconds(0);
          let checkOutTime = parsePunchMoment(entry.checkOut)
            ?.clone()
            .seconds(0)
            .milliseconds(0);
          if (checkInTime && checkOutTime) {
            checkOutTime = alignOvernightCheckout(
              checkInTime,
              checkOutTime,
              shiftStart,
              shiftEnd,
            );
          }

          const allowedTime = shiftStart
            .clone()
            .add(AttendanceSettings?.graceMinutes || 0, "minutes")
            .seconds(0)
            .milliseconds(0);

          let attendanceStatus = "Present";
          if (!checkInTime) {
            attendanceStatus = leaveLabel || "Absent";
          } else if (checkInTime.isAfter(allowedTime)) {
            const minutesLate = checkInTime.diff(allowedTime, "minutes");
            if (minutesLate > 0) {
              if (!AttendanceSettings) {
                attendanceStatus = "On Time";
              } else if (minutesLate >= 60) {
                const hours = Math.floor(minutesLate / 60);
                const mins = minutesLate % 60;
                attendanceStatus =
                  mins === 0
                    ? `Late by ${hours} hr${hours > 1 ? "s" : ""}`
                    : `Late by ${hours} hr${hours > 1 ? "s" : ""} ${mins} min`;
              } else {
                attendanceStatus = `Late by ${minutesLate} min`;
              }
            } else {
              attendanceStatus = "Present";
            }
          } else if (!checkOutTime) {
            attendanceStatus = "Present";
          } else if (checkOutTime.isBefore(shiftEnd)) {
            attendanceStatus = "Half Day";
          } else {
            attendanceStatus = "On Time";
          }

          if (leaveLabel && !isHalfLeave) {
            // Full-day leave wins over a stray punch
            status = leaveLabel;
          } else if (isHalfLeave && leaveLabel) {
            status = `${leaveLabel} · ${attendanceStatus}`;
          } else {
            status = attendanceStatus;
          }
        } else if (leaveLabel) {
          status = leaveLabel;
        } else if (entry?.isWeekOff || isEmpWeekOffDate(dateStr, dayNum)) {
          status = "Week Off";
        } else if (HolidayData) {
          status = "Gazetted Holiday";
        } else {
          status = hasPunch ? "Present" : "Absent";
        }
      } else if (leaveLabel) {
        status = leaveLabel;
      } else if (HolidayData) {
        status = "Gazetted Holiday";
      } else if (isEmpWeekOffDate(dateStr, dayNum)) {
        status = "Week Off";
      } else {
        status = hasPunch ? "Present" : "Absent";
      }

      const dateStrForHours = currentDate.format("YYYY-MM-DD");
      const checkInFmt = parsePunchMoment(entry?.checkIn);
      let checkOutFmt = parsePunchMoment(entry?.checkOut);
      const shiftForHours = getEmpShiftForDate(dateStrForHours, dayNum);
      let workedHours = 0;
      let expectedHours = 0;
      if (shiftForHours && !shiftForHours.is_week_off) {
        const sStart = (
          clockOnDate(dateStrForHours, shiftForHours.startTime) ||
          moment(
            `${dateStrForHours} ${shiftForHours.startTime}`,
            "YYYY-MM-DD HH:mm:ss",
          )
        )
          .clone()
          .seconds(0)
          .milliseconds(0);
        let sEnd = (
          clockOnDate(dateStrForHours, shiftForHours.endTime) ||
          moment(
            `${dateStrForHours} ${shiftForHours.endTime}`,
            "YYYY-MM-DD HH:mm:ss",
          )
        )
          .clone()
          .seconds(0)
          .milliseconds(0);
        if (sEnd.isBefore(sStart) || sEnd.isSame(sStart)) sEnd.add(1, "day");
        expectedHours = Math.max(0, sEnd.diff(sStart, "hours", true));
        if (checkInFmt && checkOutFmt) {
          checkOutFmt = alignOvernightCheckout(
            checkInFmt,
            checkOutFmt.clone().seconds(0).milliseconds(0),
            sStart,
            sEnd,
          );
          workedHours = Math.max(
            0,
            checkOutFmt.diff(
              checkInFmt.clone().seconds(0).milliseconds(0),
              "hours",
              true,
            ),
          );
        }
      } else if (checkInFmt && checkOutFmt) {
        let out = checkOutFmt.clone().seconds(0).milliseconds(0);
        const inn = checkInFmt.clone().seconds(0).milliseconds(0);
        if (!out.isAfter(inn)) out.add(1, "day");
        workedHours = Math.max(0, out.diff(inn, "hours", true));
      }

      const workedRounded = Number(workedHours.toFixed(2));
      const expectedRounded = Number(expectedHours.toFixed(2));
      const hoursLabel = (() => {
        const totalMin = Math.round(workedRounded * 60);
        return `${Math.floor(totalMin / 60)} hr ${totalMin % 60} min`;
      })();

      data.push({
        date: dateStrForHours,
        checkIn: checkInFmt ? checkInFmt.format("HH:mm") : null,
        checkOut: parsePunchMoment(entry?.checkOut)
          ? parsePunchMoment(entry.checkOut).format("HH:mm")
          : null,
        status,
        day: currentDate.format("dddd"),
        image: HolidayData?.image ?? null,
        holidayName: HolidayData?.holiday_name ?? null,
        leaveType: leaveDuration || null,
        workedHours: workedRounded,
        workedHoursLabel: hoursLabel,
        expectedHours: expectedRounded,
      });
    }
    data = data.sort((a, b) => new Date(b.date) - new Date(a.date));
    finalResult.push({
      employee_name: Helper.capitalizeFirstLetter(
        `${emp.firstName} ${emp.lastName}`,
      ),
      data,
    });

    const holidayWhereMonth = {
      tenantId,
      branchId,
      status: "active",
      [Op.and]: [
        where(fn("EXTRACT", literal('MONTH FROM "date"')), month),
        where(fn("EXTRACT", literal('YEAR FROM "date"')), year),
      ],
    };
    if (rhTypeIds.length) {
      holidayWhereMonth.holiday_type = { [Op.notIn]: rhTypeIds };
    }
    const holidayData = await holiday.findAll({
      where: holidayWhereMonth,
      order: [["date", "ASC"]],
      raw: true,
    });

    let workingDays = Helper.getWorkingholidays(
      year,
      month,
      WeekOff.hasFixedWeekOff(emp)
        ? WeekOff.getFixedWeekOffDays(emp).map((d) => dayMap[d])
        : weekOffDays,
      holidayData,
    );

    const summary = Helper.calculateAttendanceSummary(
      finalResult,
      shiftMap,
      AttendanceSettings,
      workingDays,
      hasEmpWeekOffConfig
        ? (dateStr) => isEmpWeekOffDate(dateStr, moment(dateStr).day())
        : null,
      (dateStr) => getEmpShiftForDate(dateStr, moment(dateStr).day()),
    );

    const dataAsc = [...data].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    );
    const latePayrollPreview = Helper.computeLatePayrollPreview(
      shiftMap,
      dataAsc,
      AttendanceSettings,
      hasEmpWeekOffConfig
        ? (dateStr) => getEmpShiftForDate(dateStr, moment(dateStr).day())
        : null,
    );

    return Helper.response(
      true,
      "Record Found Successfully!",
      {
        AttendanceList: finalResult,
        summary,
        latePayrollPreview,
        // Portal KPI cards + Monthly Summary donut (counted here, not in the browser)
        statusCounts: buildAttendanceStatusCounts(data),
      },
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching attendance:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

// commented by 20/10/2026
// exports.getAttendance = async (req, res) => {
//   const { month, year } = req.body;
//   const tenantId = req.users?.tenantId;
//   const emp_id = req.users?.id;
//   const shift_id = req.users?.shift_id;
//   const branchId = req.users && req.users.branchId;

//   if (!branchId || branchId == "null") {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }
//   if (!month || !year) {
//     return Helper.response(false, "Month and year are required.", [], res, 400);
//   }

//   try {
//     const startDate = moment(
//       `${year}-${String(month).padStart(2, "0")}-01`,
//       "YYYY-MM-DD",
//     );
//     const endDate = startDate.clone().endOf("month");
//     // const totalDays = endDate.date();/
//     // Get today's date for comparison
//     const today = moment();

//     // Determine the last day to loop up to
//     let loopEndDate = endDate;

//     // If selected month and year are current, stop at today’s date
//     if (startDate.isSame(today, "month") && startDate.isSame(today, "year")) {
//       loopEndDate = today.clone();
//     }

//     const totalDays = loopEndDate.date();
//     let shiftMap = await Shift.findAll({
//       where: { tenantId, shift: shift_id, branchId },
//       attributes: ["day_of_week", "is_week_off", "startTime", "endTime"],
//       raw: true,
//     });

//     // Map day_of_week to number
//     shiftMap.forEach((s) => {
//       s.day_num =
//         typeof s.day_of_week == "string"
//           ? dayMap[s.day_of_week]
//           : s.day_of_week;
//     });

//     const weekOffDays = shiftMap
//       .filter((s) => s.is_week_off)
//       .map((s) => s.day_num);

//     const emp = await empPersonal.findOne({
//       where: { id: emp_id, branchId },
//       attributes: ["id", "firstName", "lastName"],
//       raw: true,
//     });
//     if (!emp) return Helper.response(false, "Employee not found", [], res, 404);

//     const records = await attendance.findAll({
//       where: {
//         employeeId: emp_id,
//         check_in_time: {
//           [Op.between]: [
//             startDate.format("YYYY-MM-DD 00:00:00"),
//             endDate.format("YYYY-MM-DD 23:59:59"),
//           ],
//         },
//         branchId,
//       },
//       raw: true,
//     });

//     const AttendanceSettings = await attendanceSetting.findOne({
//       where: { tenantId, branchId },
//       raw: true,
//     });
//     // const HolidayData = await holiday.findAll({
//     //   where: {
//     //     tenantId,
//     //     [Op.and]: [
//     //       where(fn("MONTH", col("date")), month),
//     //       where(fn("YEAR", col("date")), year),
//     //     ],
//     //   },
//     //   order: [["date", "ASC"]], // optional, sort by date
//     //   raw: true,
//     // });

//     // Group attendance by day
//     const groupedRecords = {};
//     records.forEach((r) => {
//       const day = moment(r.check_in_time).date();
//       if (!groupedRecords[r.employeeId]) groupedRecords[r.employeeId] = {};
//       groupedRecords[r.employeeId][day] = {
//         checkIn: r.check_in_time || null,
//         checkOut: r.check_out_time || null,
//       };
//     });

//     const finalResult = [];
//     const recordMap = groupedRecords[emp.id] || {};
//     let data = [];

//     for (let i = 1; i <= totalDays; i++) {
//       let HolidayData;
//       const currentDate = moment(`${year}-${month}-${i}`, "YYYY-MM-DD");
//       const dayNum = currentDate.day();
//       const entry = recordMap[i];
//       let status;

//       if (!entry) {
//         HolidayData = await holiday.findOne({
//           where: {
//             tenantId,

//             date: currentDate,
//           },
//           order: [["date", "ASC"]],
//           raw: true,
//         });
//         if (HolidayData) {
//           status = "Holiday";
//         } else {
//           const leaveData = await leave_application.findOne({
//             where: {
//               employeeId: emp_id,
//               tenantId,
//               branchId,
//               fromDate: { [Op.lte]: currentDate },
//               toDate: { [Op.gte]: currentDate },
//               status: {
//                 [Op.ne]: "self_declined",
//               },
//             },
//           });
//           //           const leaveData = await leave_application.findOne({
//           //   where: {
//           //     [Op.or]: [
//           //       { fromDate: new Date(currentDate) },
//           //       { toDate: new Date(currentDate) }
//           //     ]
//           //   }
//           // })
//           if (leaveData) {
//             if (leaveData?.duration_type == "first_half") {
//               status = "First Half";
//             } else if (leaveData?.duration_type == "second_half") {
//               status = "Second Half";
//             } else {
//               status = "On Leave";
//             }
//           } else if (weekOffDays.includes(dayNum)) {
//             status = "Week Off";
//           } else {
//             status = "Absent";
//           }
//         }
//       }
//       // Absent
//       // else if (!entry?.checkIn || !entry?.checkOut) {
//       //   status = "Present";
//       // }
//       // Check shift
//       else if (shiftMap.length > 0) {
//         const shiftForDay = shiftMap.find((s) => s.day_num == dayNum);
//         if (shiftForDay) {
//           let shiftStart = moment(
//             `${currentDate.format("YYYY-MM-DD")} ${shiftForDay.startTime}`,
//             "YYYY-MM-DD HH:mm:ss",
//           );
//           let shiftEnd = moment(
//             `${currentDate.format("YYYY-MM-DD")} ${shiftForDay.endTime}`,
//             "YYYY-MM-DD HH:mm:ss",
//           );

//           // Handle overnight shift
//           if (shiftEnd.isBefore(shiftStart)) shiftEnd.add(1, "day");

//           // const checkInTime = moment(entry.checkIn);
//           // const checkOutTime = moment(entry.checkOut);
//           // const allowedTime = shiftStart
//           //   .clone()
//           //   .add(AttendanceSettings.graceMinutes, "minutes");

//           const checkInTime = moment(entry.checkIn).seconds(0).milliseconds(0);
//           const checkOutTime = moment(entry.checkOut)
//             .seconds(0)
//             .milliseconds(0);
//           const allowedTime = shiftStart
//             .clone()
//             .add(AttendanceSettings?.graceMinutes, "minutes")
//             .seconds(0)
//             .milliseconds(0);

//           if (checkInTime.isAfter(allowedTime)) {
//             // const minutesLate = checkInTime.diff(allowedTime, "minutes");
//             // status = `Late by ${minutesLate} Min`;
//             const minutesLate = checkInTime.diff(allowedTime, "minutes");
//             if (minutesLate > 0) {
//               // const leavelateData = await leave_application.findOne({
//               //   where: {
//               //     employeeId: emp_id,
//               //     tenantId,
//               //     branchId,
//               //     status: {
//               //       [Op.ne]: "self_declined",
//               //     },
//               //     [Op.or]: [
//               //       { fromDate: currentDate },
//               //       { toDate: currentDate },
//               //       {
//               //         fromDate: { [Op.lte]: currentDate },
//               //         toDate: { [Op.gte]: currentDate },
//               //       },
//               //     ],
//               //   },
//               // });
//               const leavelateData = await leave_application.findOne({
//                 where: {
//                   employeeId: emp_id,
//                   tenantId,
//                   branchId,
//                   status: { [Op.ne]: "self_declined" },
//                   fromDate: { [Op.lte]: currentDate },
//                   toDate: { [Op.gte]: currentDate },
//                 },
//               });

//               if (leavelateData) {
//                 if (leavelateData?.duration_type == "first_half") {
//                   status = "First Half";
//                 } else if (leavelateData?.duration_type == "second_half") {
//                   status = "Second Half";
//                 } else {
//                   status = "On Leave";
//                 }
//               } else {
//                 if (!AttendanceSettings) {
//                   status = "On Time";
//                 } else {
//                   if (minutesLate >= 60) {
//                     const hours = Math.floor(minutesLate / 60);
//                     const mins = minutesLate % 60;

//                     if (mins === 0) {
//                       status = `Late by ${hours} hr${hours > 1 ? "s" : ""}`;
//                     } else {
//                       status = `Late by ${hours} hr${
//                         hours > 1 ? "s" : ""
//                       } ${mins} min`;
//                     }
//                   } else {
//                     status = `Late by ${minutesLate} min`;
//                   }
//                 }
//               }
//             } else {
//               status = "Absent";
//             }
//           } else if (checkOutTime.isBefore(shiftEnd)) {
//             status = "Half Day";
//           } else {
//             status = "On Time";
//           }
//         } else {
//           status = "Absent";
//         }
//       }

//       data.push({
//         date: currentDate.format("YYYY-MM-DD"),
//         checkIn: entry?.checkIn ? moment(entry.checkIn).format("HH:mm") : null,
//         checkOut: entry?.checkOut
//           ? moment(entry.checkOut).format("HH:mm")
//           : null,
//         status,
//         day: currentDate.format("dddd"),
//         image: HolidayData?.image ?? null,
//         holidayName: HolidayData?.holiday_name ?? null,
//       });
//     }
//     data = data.sort((a, b) => new Date(b.date) - new Date(a.date));
//     finalResult.push({
//       employee_name: Helper.capitalizeFirstLetter(
//         `${emp.firstName} ${emp.lastName}`,
//       ),
//       data,
//     });

//     const holidayData = await holiday.findAll({
//       where: {
//         tenantId,
//         branchId,
//         [Op.and]: [
//           where(fn("EXTRACT", literal('MONTH FROM "date"')), month),
//           where(fn("EXTRACT", literal('YEAR FROM "date"')), year),
//         ],
//       },
//       order: [["date", "ASC"]],
//       raw: true,
//     });

//     let workingDays = Helper.getWorkingholidays(
//       year,
//       month,
//       weekOffDays,
//       holidayData,
//     );

//     const summary = Helper.calculateAttendanceSummary(
//       finalResult,
//       shiftMap,
//       AttendanceSettings,
//       workingDays,
//     );

//     const dataAsc = [...data].sort(
//       (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
//     );
//     const latePayrollPreview = Helper.computeLatePayrollPreview(
//       shiftMap,
//       dataAsc,
//       AttendanceSettings,
//     );

//     return Helper.response(
//       true,
//       "Record Found Successfully!",
//       {
//         AttendanceList: finalResult,
//         summary,
//         latePayrollPreview,
//       },
//       res,
//       200,
//     );
//   } catch (error) {
//     console.error("Error fetching attendance:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

// exports.getAttendance = async (req, res) => {
//   const { month, year } = req.body;
//   const tenantId = req.users?.tenantId;
//   const emp_id = req.users?.id;
//   const shift_id = req.users?.shift_id;
//   const branchId = req.users && req.users.branchId;

//   if (!branchId || branchId == "null") {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }
//   if (!month || !year) {
//     return Helper.response(false, "Month and year are required.", [], res, 400);
//   }

//   try {
//     const startDate = moment(
//       `${year}-${String(month).padStart(2, "0")}-01`,
//       "YYYY-MM-DD",
//     );
//     const endDate = startDate.clone().endOf("month");
//     // const totalDays = endDate.date();/
//     // Get today's date for comparison
//     const today = moment();

//     // Determine the last day to loop up to
//     let loopEndDate = endDate;

//     // If selected month and year are current, stop at today’s date
//     if (startDate.isSame(today, "month") && startDate.isSame(today, "year")) {
//       loopEndDate = today.clone();
//     }

//     const totalDays = loopEndDate.date();
//     let shiftMap = await Shift.findAll({
//       where: { tenantId, shift: shift_id, branchId },
//       attributes: ["day_of_week", "is_week_off", "startTime", "endTime"],
//       raw: true,
//     });

//     // Map day_of_week to number
//     shiftMap.forEach((s) => {
//       s.day_num =
//         typeof s.day_of_week == "string"
//           ? dayMap[s.day_of_week]
//           : s.day_of_week;
//     });

//     const weekOffDays = shiftMap
//       .filter((s) => s.is_week_off)
//       .map((s) => s.day_num);

//     const emp = await empPersonal.findOne({
//       where: { id: emp_id, branchId },
//       attributes: ["id", "firstName", "lastName"],
//       raw: true,
//     });
//     if (!emp) return Helper.response(false, "Employee not found", [], res, 404);

//     const records = await attendance.findAll({
//       where: {
//         employeeId: emp_id,
//         check_in_time: {
//           [Op.between]: [
//             startDate.format("YYYY-MM-DD 00:00:00"),
//             endDate.format("YYYY-MM-DD 23:59:59"),
//           ],
//         },
//         branchId,
//       },
//       raw: true,
//     });

//     const AttendanceSettings = await attendanceSetting.findOne({
//       where: { tenantId, branchId },
//       raw: true,
//     });
//     // const HolidayData = await holiday.findAll({
//     //   where: {
//     //     tenantId,
//     //     [Op.and]: [
//     //       where(fn("MONTH", col("date")), month),
//     //       where(fn("YEAR", col("date")), year),
//     //     ],
//     //   },
//     //   order: [["date", "ASC"]], // optional, sort by date
//     //   raw: true,
//     // });

//     // Group attendance by day
//     const groupedRecords = {};
//     records.forEach((r) => {
//       const day = moment(r.check_in_time).date();
//       if (!groupedRecords[r.employeeId]) groupedRecords[r.employeeId] = {};
//       groupedRecords[r.employeeId][day] = {
//         checkIn: r.check_in_time || null,
//         checkOut: r.check_out_time || null,
//       };
//     });

//     const finalResult = [];
//     const recordMap = groupedRecords[emp.id] || {};
//     let data = [];

//     for (let i = 1; i <= totalDays; i++) {
//       let HolidayData;
//       const currentDate = moment(`${year}-${month}-${i}`, "YYYY-MM-DD");
//       const dayNum = currentDate.day();
//       const entry = recordMap[i];
//       let status;

//       if (!entry) {
//         HolidayData = await holiday.findOne({
//           where: {
//             tenantId,

//             date: currentDate,
//           },
//           order: [["date", "ASC"]],
//           raw: true,
//         });
//         if (HolidayData) {
//           status = "Holiday";
//         } else {
//           const leaveData = await leave_application.findOne({
//             where: {
//               employeeId: emp_id,
//               tenantId,
//               branchId,
//               fromDate: { [Op.lte]: currentDate },
//               toDate: { [Op.gte]: currentDate },
//               status: {
//                 [Op.ne]: "self_declined",
//               },
//             },
//           });
//           //           const leaveData = await leave_application.findOne({
//           //   where: {
//           //     [Op.or]: [
//           //       { fromDate: new Date(currentDate) },
//           //       { toDate: new Date(currentDate) }
//           //     ]
//           //   }
//           // })
//           if (leaveData) {
//             if (leaveData?.duration_type == "first_half") {
//               status = "First Half";
//             } else if (leaveData?.duration_type == "second_half") {
//               status = "Second Half";
//             } else {
//               status = "On Leave";
//             }
//           } else if (weekOffDays.includes(dayNum)) {
//             status = "Week Off";
//           } else {
//             status = "Absent";
//           }
//         }
//       }
//       // Absent
//       // else if (!entry?.checkIn || !entry?.checkOut) {
//       //   status = "Present";
//       // }
//       // Check shift
//       else if (shiftMap.length > 0) {
//         const shiftForDay = shiftMap.find((s) => s.day_num == dayNum);
//         if (shiftForDay) {
//           let shiftStart = moment(
//             `${currentDate.format("YYYY-MM-DD")} ${shiftForDay.startTime}`,
//             "YYYY-MM-DD HH:mm:ss",
//           );
//           let shiftEnd = moment(
//             `${currentDate.format("YYYY-MM-DD")} ${shiftForDay.endTime}`,
//             "YYYY-MM-DD HH:mm:ss",
//           );

//           // Handle overnight shift
//           if (shiftEnd.isBefore(shiftStart)) shiftEnd.add(1, "day");

//           // const checkInTime = moment(entry.checkIn);
//           // const checkOutTime = moment(entry.checkOut);
//           // const allowedTime = shiftStart
//           //   .clone()
//           //   .add(AttendanceSettings.graceMinutes, "minutes");

//           const checkInTime = moment(entry.checkIn).seconds(0).milliseconds(0);
//           const checkOutTime = moment(entry.checkOut)
//             .seconds(0)
//             .milliseconds(0);
//           const allowedTime = shiftStart
//             .clone()
//             .add(AttendanceSettings?.graceMinutes, "minutes")
//             .seconds(0)
//             .milliseconds(0);

//           if (checkInTime.isAfter(allowedTime)) {
//             // const minutesLate = checkInTime.diff(allowedTime, "minutes");
//             // status = `Late by ${minutesLate} Min`;
//             const minutesLate = checkInTime.diff(allowedTime, "minutes");
//             if (minutesLate > 0) {
//               // const leavelateData = await leave_application.findOne({
//               //   where: {
//               //     employeeId: emp_id,
//               //     tenantId,
//               //     branchId,
//               //     status: {
//               //       [Op.ne]: "self_declined",
//               //     },
//               //     [Op.or]: [
//               //       { fromDate: currentDate },
//               //       { toDate: currentDate },
//               //       {
//               //         fromDate: { [Op.lte]: currentDate },
//               //         toDate: { [Op.gte]: currentDate },
//               //       },
//               //     ],
//               //   },
//               // });
//               const leavelateData = await leave_application.findOne({
//                 where: {
//                   employeeId: emp_id,
//                   tenantId,
//                   branchId,
//                   status: { [Op.ne]: "self_declined" },
//                   fromDate: { [Op.lte]: currentDate },
//                   toDate: { [Op.gte]: currentDate },
//                 },
//               });

//               if (leavelateData) {
//                 if (leavelateData?.duration_type == "first_half") {
//                   status = "First Half";
//                 } else if (leavelateData?.duration_type == "second_half") {
//                   status = "Second Half";
//                 } else {
//                   status = "On Leave";
//                 }
//               } else {
//                 if (!AttendanceSettings) {
//                   status = "On Time";
//                 } else {
//                   if (minutesLate >= 60) {
//                     const hours = Math.floor(minutesLate / 60);
//                     const mins = minutesLate % 60;

//                     if (mins === 0) {
//                       status = `Late by ${hours} hr${hours > 1 ? "s" : ""}`;
//                     } else {
//                       status = `Late by ${hours} hr${
//                         hours > 1 ? "s" : ""
//                       } ${mins} min`;
//                     }
//                   } else {
//                     status = `Late by ${minutesLate} min`;
//                   }
//                 }
//               }
//             } else {
//               status = "Absent";
//             }
//           } else if (checkOutTime.isBefore(shiftEnd)) {
//             status = "Half Day";
//           } else {
//             status = "On Time";
//           }
//         } else {
//           status = "Absent";
//         }
//       }

//       data.push({
//         date: currentDate.format("YYYY-MM-DD"),
//         checkIn: entry?.checkIn ? moment(entry.checkIn).format("HH:mm") : null,
//         checkOut: entry?.checkOut
//           ? moment(entry.checkOut).format("HH:mm")
//           : null,
//         status,
//         day: currentDate.format("dddd"),
//         image: HolidayData?.image ?? null,
//         holidayName: HolidayData?.holiday_name ?? null,
//       });
//     }
//     data = data.sort((a, b) => new Date(b.date) - new Date(a.date));
//     finalResult.push({
//       employee_name: Helper.capitalizeFirstLetter(
//         `${emp.firstName} ${emp.lastName}`,
//       ),
//       data,
//     });

//     const holidayData = await holiday.findAll({
//       where: {
//         tenantId,
//         branchId,
//         [Op.and]: [
//           where(fn("EXTRACT", literal('MONTH FROM "date"')), month),
//           where(fn("EXTRACT", literal('YEAR FROM "date"')), year),
//         ],
//       },
//       order: [["date", "ASC"]],
//       raw: true,
//     });

//     let workingDays = Helper.getWorkingholidays(
//       year,
//       month,
//       weekOffDays,
//       holidayData,
//     );

//     const summary = Helper.calculateAttendanceSummary(
//       finalResult,
//       shiftMap,
//       AttendanceSettings,
//       workingDays,
//     );

//     return Helper.response(
//       true,
//       "Record Found Successfully!",
//       {
//         AttendanceList: finalResult,
//         summary,
//       },
//       res,
//       200,
//     );
//   } catch (error) {
//     console.error("Error fetching attendance:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };
// exports.getAttendance = async (req, res) => {
//   const { month, year } = req.body;
//   const tenantId = req.users?.tenantId;
//   const emp_id = req.users?.id;
//   const shift_id = req.users?.shift_id;
//   const branchId = req.users && req.users.branchId;

//   if (!branchId || branchId=='null') {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }

//   if (!month || !year) {
//     return Helper.response(false, "Month and year are required.", [], res, 400);
//   }

//   try {
//     const startDate = moment(
//       `${year}-${String(month).padStart(2, "0")}-01`,
//       "YYYY-MM-DD"
//     );
//     const endDate = startDate.clone().endOf("month");
//     // const totalDays = endDate.date();/
//     // Get today's date for comparison
//     const today = moment();

//     // Determine the last day to loop up to
//     let loopEndDate = endDate;

//     // If selected month and year are current, stop at today’s date
//     if (startDate.isSame(today, "month") && startDate.isSame(today, "year")) {
//       loopEndDate = today.clone();
//     }

//     const totalDays = loopEndDate.date();
//     let shiftMap = await Shift.findAll({
//       where: { branchId, tenantId, shift: shift_id },
//       attributes: ["day_of_week", "is_week_off", "startTime", "endTime"],
//       raw: true,
//     });

//     // Map day_of_week to number
//     shiftMap.forEach((s) => {
//       s.day_num =
//         typeof s.day_of_week == "string"
//           ? dayMap[s.day_of_week]
//           : s.day_of_week;
//     });

//     const weekOffDays = shiftMap
//       .filter((s) => s.is_week_off)
//       .map((s) => s.day_num);

//     const emp = await empPersonal.findOne({
//       where: { id: emp_id },
//       attributes: ["id", "firstName", "lastName"],
//       raw: true,
//     });
//     if (!emp) return Helper.response(false, "Employee not found", [], res, 404);

//     const records = await attendance.findAll({
//       where: {
//         branchId,
//         employeeId: emp_id,
//         check_in_time: {
//           [Op.between]: [
//             startDate.format("YYYY-MM-DD 00:00:00"),
//             endDate.format("YYYY-MM-DD 23:59:59"),
//           ],
//         },
//       },
//       raw: true,
//     });

//     const AttendanceSettings = await attendanceSetting.findOne({
//       where: { branchId, tenantId },
//       raw: true,
//     });
//     // const HolidayData = await holiday.findAll({
//     //   where: {
//     //     tenantId,
//     //     [Op.and]: [
//     //       where(fn("MONTH", col("date")), month),
//     //       where(fn("YEAR", col("date")), year),
//     //     ],
//     //   },
//     //   order: [["date", "ASC"]], // optional, sort by date
//     //   raw: true,
//     // });

//     // Group attendance by day
//     const groupedRecords = {};
//     records.forEach((r) => {
//       const day = moment(r.check_in_time).date();
//       if (!groupedRecords[r.employeeId]) groupedRecords[r.employeeId] = {};
//       groupedRecords[r.employeeId][day] = {
//         checkIn: r.check_in_time || null,
//         checkOut: r.check_out_time || null,
//       };
//     });

//     const finalResult = [];
//     const recordMap = groupedRecords[emp.id] || {};
//     let data = [];

//     for (let i = 1; i <= totalDays; i++) {
//       let HolidayData;
//       const currentDate = moment(`${year}-${month}-${i}`, "YYYY-MM-DD");
//       const dayNum = currentDate.day();
//       const entry = recordMap[i];
//       let status;

//       if (!entry) {
//         HolidayData = await holiday.findOne({
//           where: {
//             branchId,
//             tenantId,

//             date: currentDate,
//           },
//           order: [["date", "ASC"]],
//           raw: true,
//         });
//         if (HolidayData) {
//           status = "Holiday";
//         } else {
//           const leaveData = await leave_application.findOne({
//             where: {
//               branchId,
//               employeeId: emp_id,
//               tenantId,
//               [Op.or]: [
//                 { fromDate: { [Op.lte]: currentDate } }, // fromDate <= currentDate
//                 { toDate: { [Op.gte]: currentDate } }, // toDate >= currentDate
//               ],
//               // [Op.or]: {
//               //   fromDate: currentDate,
//               //   toDate: currentDate,
//               // },
//               status: {
//                 [Op.ne]: "self_declined",
//               },
//             },
//           });
//           //           const leaveData = await leave_application.findOne({
//           //   where: {
//           //     [Op.or]: [
//           //       { fromDate: new Date(currentDate) },
//           //       { toDate: new Date(currentDate) }
//           //     ]
//           //   }
//           // })
//           if (leaveData) {
//             if (leaveData?.duration_type == "first_half") {
//               status = "First Half";
//             } else if (leaveData?.duration_type == "second_half") {
//               status = "Second Half";
//             } else {
//               status = "On Leave";
//             }
//           } else if (weekOffDays.includes(dayNum)) {
//             status = "Week Off";
//           } else {
//             status = "Absent";
//           }
//         }
//       }
//       // Absent
//       // else if (!entry?.checkIn || !entry?.checkOut) {
//       //   status = "Present";
//       // }
//       // Check shift
//       else if (shiftMap.length > 0) {
//         const shiftForDay = shiftMap.find((s) => s.day_num == dayNum);
//         if (shiftForDay) {
//           let shiftStart = moment(
//             `${currentDate.format("YYYY-MM-DD")} ${shiftForDay.startTime}`,
//             "YYYY-MM-DD HH:mm:ss"
//           );
//           let shiftEnd = moment(
//             `${currentDate.format("YYYY-MM-DD")} ${shiftForDay.endTime}`,
//             "YYYY-MM-DD HH:mm:ss"
//           );

//           // Handle overnight shift
//           if (shiftEnd.isBefore(shiftStart)) shiftEnd.add(1, "day");

//           // const checkInTime = moment(entry.checkIn);
//           // const checkOutTime = moment(entry.checkOut);
//           // const allowedTime = shiftStart
//           //   .clone()
//           //   .add(AttendanceSettings.graceMinutes, "minutes");

//           const checkInTime = moment(entry.checkIn).seconds(0).milliseconds(0);
//           const checkOutTime = moment(entry.checkOut)
//             .seconds(0)
//             .milliseconds(0);
//           const allowedTime = shiftStart
//             .clone()
//             .add(AttendanceSettings.graceMinutes, "minutes")
//             .seconds(0)
//             .milliseconds(0);

//           if (checkInTime.isAfter(allowedTime)) {
//             // const minutesLate = checkInTime.diff(allowedTime, "minutes");
//             // status = `Late by ${minutesLate} Min`;
//             const minutesLate = checkInTime.diff(allowedTime, "minutes");
//             if (minutesLate > 0) {
//               const leavelateData = await leave_application.findOne({
//                 where: {
//                   employeeId: emp_id,
//                   tenantId,
//                   branchId,
//                   status: {
//                     [Op.ne]: "self_declined",
//                   },
//                   [Op.or]: [
//                     { fromDate: currentDate },
//                     { toDate: currentDate },
//                     {
//                       fromDate: { [Op.lte]: currentDate },
//                       toDate: { [Op.gte]: currentDate },
//                     },
//                   ],
//                 },
//               });

//               if (leavelateData) {
//                 if (leavelateData?.duration_type == "first_half") {
//                   status = "First Half";
//                 } else if (leavelateData?.duration_type == "second_half") {
//                   status = "Second Half";
//                 } else {
//                   status = "On Leave";
//                 }
//               } else {
//                 if (minutesLate >= 60) {
//                   const hours = Math.floor(minutesLate / 60);
//                   const mins = minutesLate % 60;

//                   if (mins === 0) {
//                     status = `Late by ${hours} hr${hours > 1 ? "s" : ""}`;
//                   } else {
//                     status = `Late by ${hours} hr${
//                       hours > 1 ? "s" : ""
//                     } ${mins} min`;
//                   }
//                 } else {
//                   status = `Late by ${minutesLate} min`;
//                 }
//               }
//             } else {
//               status = "Absent";
//             }
//           } else if (checkOutTime.isBefore(shiftEnd)) {
//             status = "Half Day";
//           } else {
//             status = "On Time";
//           }
//         } else {
//           status = "Absent";
//         }
//       }

//       data.push({
//         date: currentDate.format("YYYY-MM-DD"),
//         checkIn: entry?.checkIn ? moment(entry.checkIn).format("HH:mm") : null,
//         checkOut: entry?.checkOut
//           ? moment(entry.checkOut).format("HH:mm")
//           : null,
//         status,
//         day: currentDate.format("dddd"),
//         image: HolidayData?.image ?? null,
//         holidayName: HolidayData?.holiday_name ?? null,
//       });
//     }
//     data = data.sort((a, b) => new Date(b.date) - new Date(a.date));
//     finalResult.push({
//       employee_name: Helper.capitalizeFirstLetter(
//         `${emp.firstName} ${emp.lastName}`
//       ),
//       data,
//     });

//     const holidayData = await holiday.findAll({
//       where: {
//         tenantId,
//         branchId,
//         [Op.and]: [
//           where(fn("EXTRACT", literal('MONTH FROM "date"')), month),
//           where(fn("EXTRACT", literal('YEAR FROM "date"')), year),
//         ],
//       },
//       order: [["date", "ASC"]],
//       raw: true,
//     });

//     let workingDays = Helper.getWorkingholidays(
//       year,
//       month,
//       weekOffDays,
//       holidayData
//     );

//     const summary = Helper.calculateAttendanceSummary(
//       finalResult,
//       shiftMap,
//       AttendanceSettings,
//       workingDays
//     );

//     return Helper.response(
//       true,
//       "Record Found Successfully!",
//       {
//         AttendanceList: finalResult,
//         summary,
//       },
//       res,
//       200
//     );
//   } catch (error) {
//     console.error("Error fetching attendance:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

exports.employeeByDepartment = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const reportingPersonId = req.users?.id;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  if (!tenantId) {
    return Helper.response(false, "User Not Found", [], res, 404);
  }

  try {
    // Fetch all active departments
    const departments = await Department.findAll({
      where: {
        tenantId,
        branchId,
        status: "active",
      },
    });

    // For each department, fetch employees
    const data = await Promise.all(
      departments.map(async (dept) => {
        const employees = await empPersonal.findAll({
          where: {
            tenantId,
            status: "active",
            reportingPersonId,
            branchId,
            departmentId: dept.id,
          },
          raw: true,
          attributes: [
            "id",
            "tenantId",
            "firstName",
            "lastName",
            "email",
            "mobile",
            "alternateMobile",
            "permanentAddress",
            "dateOfBirth",
            "age",
            "designationId",
            "empCode",
            "reportingPersonId",
            "empType",
            "joiningDate",
            "city",
            "country",
            "status",
            "state",
            "pinCode",
            "nationality",
            "bloodGroup",
            "shift_id",
            "fatherName",
            "motherName",
            "panNo",
            "adhaarNo",
            "martialStatus",
            "gender",
          ],
        });

        return {
          departmentName: dept.name,
          employees: employees, // clean JSON
        };
      }),
    );
    if (data.length == 0) {
      return Helper.response(false, "No Data Found", [], res, 200);
    }
    return Helper.response(true, "Data Found Successfully", data, res, 200);
  } catch (error) {
    console.error("Error fetching employees by department:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};


exports.TeamsAttendance = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const reportingPersonId = req.users?.id;
    const role = req.users?.role;

    if (!tenantId) {
      return Helper.response(false, "User Not Found", [], res, 404);
    }

    let branchIds = [];
    const userBranchId = req.users?.branchId;
    const accessibleBranchIds = Helper.getAccessibleBranchIds(req.users);
    const branchAccessRole = Helper.isBranchAccessRole(req.users);

    // Branch-access roles (director / manager with branchIds) may omit single branchId
    if (!userBranchId && !branchAccessRole) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (branchAccessRole && !accessibleBranchIds.length) {
      return Helper.response(false, "No branch access assigned", {}, res, 200);
    }

    // ✅ Handle branch filter (director/manager with branchIds: only assigned branches)
    if (branchAccessRole) {
      branchIds = Helper.resolveBranchScope(req.query.branchId, accessibleBranchIds);
      if (!branchIds.length) {
        return Helper.response(false, "Branch not in access list", {}, res, 200);
      }
    } else if (req.query.branchId) {
      if (req.query.branchId == "All") {
        const branches = await branch.findAll({
          where: { tenantId, status: "active" },
          attributes: ["id"],
          raw: true,
        });
        branchIds = branches.map((b) => b.id);
      } else {
        branchIds = [req.query.branchId];
      }
    } else if (userBranchId) {
      branchIds = [userBranchId];
    } else {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    // ✅ Fetch Employees
    let employeeWhere = {
      tenantId,
      branchId: { [Op.in]: branchIds },
      status: "active",
    };

    if (branchAccessRole) {
      // All employees in assigned branches — no reporting hierarchy filter
    } else if (role == "manager") {
      const branchFilter = req.query.branchId === "All" ? "All" : (req.query.branchId || userBranchId);
      const subordinateIds = await Helper.getAllSubordinates(reportingPersonId, branchFilter, tenantId);
      employeeWhere.id = { [Op.in]: [...subordinateIds, reportingPersonId] };
    } else {
      employeeWhere.reportingPersonId = reportingPersonId;
    }

    const teamEmployees = await empPersonal.findAll({
      where: employeeWhere,
      attributes: [
        "id",
        "firstName",
        "lastName",
        "shift_id",
        "departmentId",
        "designationId",
        "joiningDate",
        "dateOfBirth",
        "profileImage",
        "branchId", // ✅ IMPORTANT
        "week_off_days",
      ],
      raw: true,
      order: [["createdAt", "desc"]],
    });

    if (!teamEmployees.length) {
      return Helper.response(
        true,
        "No Employee is present in the team",
        [],
        res,
        200,
      );
    }

    const employeeIds = teamEmployees.map((e) => e.id);
    const today = moment().format("YYYY-MM-DD");
    const currentDay = moment().format("dddd");

    // Collect unique IDs for batch fetching
    const uniqueBranchIds  = [...new Set(teamEmployees.map((e) => e.branchId).filter(Boolean))];
    const uniqueDesigIds   = [...new Set(teamEmployees.map((e) => e.designationId).filter(Boolean))];
    const uniqueDeptIds    = [...new Set(teamEmployees.map((e) => e.departmentId).filter(Boolean))];
    const uniqueShiftIds   = [...new Set(teamEmployees.map((e) => e.shift_id).filter(Boolean))];

    // Single round-trip: fetch everything in parallel
    const [
      records,
      allSettings,
      allDesignations,
      allBranches,
      allDepartments,
      allShifts,
      todayHoliday,
      allLeaves,
    ] = await Promise.all([
      attendance.findAll({
        where: { employeeId: { [Op.in]: employeeIds }, tenantId, date: today },
        attributes: ["employeeId", "check_in_time", "check_out_time", "is_present"],
        raw: true,
      }),
      attendanceSetting.findAll({
        where: { branchId: { [Op.in]: uniqueBranchIds }, tenantId },
        raw: true,
      }),
      Designation.findAll({
        where: { id: { [Op.in]: uniqueDesigIds } },
        attributes: ["id", "name", "branchId"],
        raw: true,
      }),
      branch.findAll({
        where: { id: { [Op.in]: uniqueBranchIds }, tenantId },
        attributes: ["id", "name"],
        raw: true,
      }),
      Department.findAll({
        where: { id: { [Op.in]: uniqueDeptIds } },
        attributes: ["id", "name", "branchId"],
        raw: true,
      }),
      Shift.findAll({
        where: { shift: { [Op.in]: uniqueShiftIds }, tenantId, status: "active" },
        raw: true,
      }),
      holiday.findOne({ where: { date: today } }),
      leave_application.findAll({
        where: {
          employeeId: { [Op.in]: employeeIds },
          fromDate: { [Op.lte]: today },
          toDate:   { [Op.gte]: today },
        },
        raw: true,
      }),
    ]);

    // Employee-wise week off (fixed days + roster) for today
    const weekOffRosterMap = await WeekOff.loadRosterMap({
      tenantId,
      employeeIds,
      from: today,
    });

    // Build lookup maps
    const settingsMap   = new Map(allSettings.map((s) => [s.branchId, s]));
    const designMap     = new Map(allDesignations.map((d) => [d.id, d]));
    const branchMapLkp  = new Map(allBranches.map((b) => [b.id, b]));
    const deptMap       = new Map(allDepartments.map((d) => [d.id, d]));
    const leaveMap      = new Map(allLeaves.map((l) => [l.employeeId, l]));

    // Synchronous map — zero per-employee DB calls
    const data = teamEmployees.map((emp) => {
      const record            = records.find((r) => r.employeeId == emp.id);
      const attendanceSettings = settingsMap.get(emp.branchId);
      const designation       = designMap.get(emp.designationId);
      const branchDetails     = branchMapLkp.get(emp.branchId);
      const department        = deptMap.get(emp.departmentId);
      const empShifts         = allShifts.filter((s) => s.shift === emp.shift_id && s.branchId === emp.branchId);
      // No week-off override => same row as before
      const todayShift        = WeekOff.effectiveShiftRow({
        emp,
        date: today,
        shiftRow: empShifts.find((s) => s.day_of_week == currentDay) || null,
        shiftRows: empShifts,
        rosterMap: weekOffRosterMap,
      });

      let status  = "Absent";
      let checkIn  = null;
      let checkOut = null;

      if (record) {
        checkIn  = record.check_in_time  ? record.check_in_time.split(" ")[1]  : null;
        checkOut = record.check_out_time ? record.check_out_time.split(" ")[1] : null;

        if (checkIn && todayShift && !todayShift.is_week_off) {
          const allowedTime  = moment(todayShift.startTime, "HH:mm:ss");
          const actualCheckIn = moment(checkIn, "HH:mm:ss");
          const graceMinutes = attendanceSettings?.graceMinutes || 0;
          const graceLimit   = allowedTime.clone().add(graceMinutes, "minutes");

          if (actualCheckIn.isAfter(graceLimit)) {
            const minutesLate = actualCheckIn.diff(graceLimit, "minutes");
            if (minutesLate >= 60) {
              const hoursLate     = Math.floor(minutesLate / 60);
              const remainingMins = minutesLate % 60;
              status = `Late by ${hoursLate} hr ${remainingMins} min`;
            } else {
              status = `Late by ${minutesLate} min`;
            }
          } else {
            status = "On Time";
          }
        }
      } else {
        if (todayHoliday) {
          status = "holiday";
        } else {
          const leaveData = leaveMap.get(emp.id);
          if (leaveData) {
            if (leaveData.fromDate == today && leaveData.toDate == today) {
              if (leaveData.duration_type == "first_half")       status = "First Half Leave";
              else if (leaveData.duration_type == "second_half") status = "Second Half Leave";
              else                                                status = "Full Day Leave";
            } else if (leaveData.fromDate == today) {
              status = leaveData.duration_type == "second_half" ? "Second Half Leave" : "Full Day Leave";
            } else if (leaveData.toDate == today) {
              status = leaveData.to_duration_type == "first_half" ? "First Half Leave" : "Full Day Leave";
            } else {
              status = "Full Day Leave";
            }
          }
        }
      }

      return {
        employeeId:   emp.id,
        employee_name: `${emp.firstName} ${emp.lastName}`,
        date:         today,
        checkIn,
        checkOut,
        status,
        branchId:     emp.branchId,
        branchName:   branchDetails?.name  ?? null,
        designation:  designation?.name    ?? null,
        department:   department?.name     ?? null,
        day:          currentDay,
        joiningDate:  emp.joiningDate,
        dateOfBirth:  emp.dateOfBirth,
        profileImage: emp.profileImage     ?? null,
      };
    });

    return Helper.response(
      true,
      "Today's Team Attendance Found Successfully!",
      data,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching today's team attendance:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};


// exports.TeamsAttendance = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const reportingPersonId = req.users?.id;
//   const role = req.users.role;
//   if (!tenantId) {
//     return Helper.response(false, "User Not Found", [], res, 404);
//   }
//   let branchId = req.users && req.users.branchId;

//   if (!branchId || branchId == "null") {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }
//   let branches
//   if(req.query.branchId){
//     branchId=req.query.branchId
//    if(branchId=='All'){
//    branches=await branch.findAll({
//       where:{
//         tenantId,
//         status:'active'
//       },
//       raw:true,
//       attributes:['id']
//      })
//         branchId=branches.length>0?branches.map((item)=>item?.id):null

//    }else{
//     branchId=[branchId]
//    }
//   }
//   try {
//     let teamEmployees;
//     if (role == "manager" || role == "director") {
//       if (branchId == "All") {

//        teamEmployees = await empPersonal.findAll({
//         where: {
//           tenantId,
//           // branchId,
//           status: "active",
//         },
//         attributes: [
//           "id",
//           "firstName",
//           "lastName",
//           "shift_id",
//           "departmentId",
//           "designationId",
//           "joiningDate",
//           "dateOfBirth",
//         ],
//         raw: true,
//         order: [["createdAt", "desc"]],
//       });
//       } else {

//         teamEmployees = await empPersonal.findAll({
//         where: {
//           tenantId,
//           branchId,
//           status: "active",
//         },
//         attributes: [
//           "id",
//           "firstName",
//           "lastName",
//           "shift_id",
//           "departmentId",
//           "designationId",
//           "joiningDate",
//           "dateOfBirth",
//         ],
//         raw: true,
//         order: [["createdAt", "desc"]],
//       })
//       }
//       // teamEmployees = await empPersonal.findAll({
//       //   where: {
//       //     tenantId,
//       //     branchId,
//       //     status: "active",
//       //   },
//       //   attributes: [
//       //     "id",
//       //     "firstName",
//       //     "lastName",
//       //     "shift_id",
//       //     "departmentId",
//       //     "designationId",
//       //     "joiningDate",
//       //     "dateOfBirth",
//       //   ],
//       //   raw: true,
//       //   order: [["createdAt", "desc"]],
//       // });
//     } else {
//       teamEmployees = await empPersonal.findAll({
//         where: {
//           tenantId,
//           branchId,
//           reportingPersonId,
//           status: "active",
//         },
//         attributes: [
//           "id",
//           "firstName",
//           "lastName",
//           "shift_id",
//           "departmentId",
//           "designationId",
//           "joiningDate",
//           "dateOfBirth",
//         ],
//         raw: true,
//         order: [["createdAt", "desc"]],
//       });
//     }

//     if (teamEmployees.length == 0) {
//       return Helper.response(
//         false,
//         "No Employee is present in the team",
//         [],
//         res,
//         404,
//       );
//     }

//     const employeeIds = teamEmployees.map((e) => e.id);

//     const today = moment().format("YYYY-MM-DD");
//     const momentToday = moment(today, "YYYY-MM-DD");

//     const records = await attendance.findAll({
//       where: {
//         employeeId: { [Op.in]: employeeIds },
//         tenantId,
//         branchId,
//         date: today,
//       },
//       attributes: [
//         "employeeId",
//         "check_in_time",
//         "check_out_time",
//         "is_present",
//       ],
//       raw: true,
//     });

//     const attendanceSettings = await attendanceSetting.findOne({
//       where: { branchId, tenantId },
//       raw: true,
//     });

//     const currentDay = momentToday.format("dddd");

//     const data = await Promise.all(
//       teamEmployees.map(async (emp) => {
//         const record = records.find((r) => r.employeeId == emp.id);
//         const designation = await Designation.findOne({
//           where: {
//             branchId,
//             id: emp?.designationId,
//           },
//         });
//         const branchDetails = await branch.findOne({
//           where: {

//             id: emp?.branchId,
//             tenantId
//           },
//           raw:true,
//           attributes:["name"]
//         });
//         const department = await Department.findOne({
//           where: {
//             branchId,
//             id: emp?.departmentId,
//           },
//         });
//         const shiftMap = await Shift.findAll({
//           where: {
//             shift: emp?.shift_id,
//             branchId,
//             tenantId,
//             status: "active",
//           },
//           raw: true,
//         });

//         // Pick the current day's shift details
//         const todayShift = shiftMap.find((s) => s.day_of_week == currentDay);

//         let status = "Absent";
//         let checkIn = null;
//         let checkOut = null;

//         if (record) {
//           checkIn = record.check_in_time
//             ? record.check_in_time.split(" ")[1]
//             : null;
//           checkOut = record.check_out_time
//             ? record.check_out_time.split(" ")[1]
//             : null;

//           if (!checkIn && !checkOut) {
//             status = "Absent";
//           } else if (todayShift && checkIn) {
//             const allowedTime = moment(todayShift.startTime, "HH:mm:ss");
//             const actualCheckIn = moment(checkIn, "HH:mm:ss");
//             const graceMinutes = attendanceSettings?.graceMinutes || 0;

//             const graceLimit = allowedTime.clone().add(graceMinutes, "minutes");

//             if (actualCheckIn.isAfter(graceLimit)) {
//               // Calculate minutes late
//               const minutesLate = actualCheckIn.diff(graceLimit, "minutes");
//               if (minutesLate >= 60) {
//                 const hoursLate = Math.floor(minutesLate / 60);
//                 const remainingMins = minutesLate % 60;
//                 status = `Late by ${hoursLate} hr ${remainingMins} min`;
//               } else {
//                 status = `Late by ${minutesLate} min`;
//               }
//             } else {
//               status = "On Time";
//             }
//           } else {
//             status = "On Time";
//           }
//         }

//         return {
//           employeeId: emp.id,
//           employee_name: `${emp.firstName} ${emp.lastName}`,
//           date: today,
//           checkIn,
//           checkOut,
//           status,
//           branchName:branchDetails?.name??null,
//           designation: designation?.name,
//           department: department?.name,
//           day: currentDay,
//           joiningDate: emp?.joiningDate,
//           dateOfBirth: emp?.dateOfBirth,
//         };
//       }),
//     );

//     return Helper.response(
//       true,
//       "Today's Team Attendance Found Successfully!",
//       data,
//       res,
//       200,
//     );
//   } catch (error) {
//     console.error("Error fetching today's team attendance:", error);
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

exports.EmployeeDetails = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const employeeId = req.users?.id; // current logged-in employee

  const branchId = req.users && req.users.branchId;

  if (!tenantId) {
    return Helper.response(false, "User Not Found", [], res, 404);
  }

  if (!employeeId) {
    return Helper.response(false, "Employee ID is required", [], res, 400);
  }

  try {
    // Find by id+tenant (multi-branch managers may not match JWT branchId alone)
    const employee = await empPersonal.findOne({
      where: {
        tenantId,
        id: employeeId,
        status: "active",
      },
      attributes: [
        "id",
        "tenantId",
        "branchId",
        "firstName",
        "lastName",
        "email",
        "mobile",
        "alternateMobile",
        "permanentAddress",
        "currentAddress",
        "dateOfBirth",
        "age",
        "designationId",
        "departmentId",
        "empCode",
        "reportingPersonId",
        "empType",
        "joiningDate",
        "city",
        "country",
        "status",
        "state",
        "pinCode",
        "nationality",
        "bloodGroup",
        "shift_id",
        "fatherName",
        "motherName",
        "panNo",
        "adhaarNo",
        "martialStatus",
        "gender",
        "role",
        "isofflineAtt",
        "isLocation",
        "isofflineAllTimeAtt",
        "profileImage",
        "emp_status",
      ],
      raw: true,
    });

    if (!employee) {
      return Helper.response(false, "Employee Not Found", [], res, 404);
    }

    // Prefer employee's own home branch for masters / attendance
    const empBranchId = employee.branchId || branchId;

    const isStateInt = Number.isInteger(Number(employee?.state)) && employee?.state !== null && employee?.state !== "";
    const isCountryInt = Number.isInteger(Number(employee?.country)) && employee?.country !== null && employee?.country !== "";
    const isCityInt = Number.isInteger(Number(employee?.city)) && employee?.city !== null && employee?.city !== "";

    const [
      bank_account,
      designation,
      department,
      state,
      country,
      city,
      employmentType,
      reportingPerson,
    ] = await Promise.all([
      BankAccount.findAll({
        where: {
          employeeId: employee.id,
          tenantId,
          ...(empBranchId ? { branchId: empBranchId } : {}),
          status: "active",
        },
        raw: true,
        attributes: [
          "id",
          "tenantId",
          "employeeId",
          "status",
          "ifscCode",
          "accountNumber",
          "bankBranch",
          "bankName",
          "accountHolderName",
        ],
        order: [["createdAt", "desc"]],
      }),
      // Same as portal login: resolve by id only (tenant/branch/status mismatches were hiding names)
      employee?.designationId
        ? Designation.findOne({
            where: { id: employee.designationId },
            attributes: ["name"],
            raw: true,
          })
        : Promise.resolve(null),
      employee?.departmentId
        ? Department.findOne({
            where: { id: employee.departmentId },
            attributes: ["name"],
            raw: true,
          })
        : Promise.resolve(null),
      isStateInt
        ? State.findOne({
            where: { id: employee?.state },
            attributes: ["name"],
            raw: true,
          })
        : employee?.state,
      isCountryInt
        ? Country.findOne({
            where: { id: employee?.country },
            attributes: ["name"],
            raw: true,
          })
        :employee?.country,
      isCityInt
        ? City.findOne({
            where: { id: employee?.city},
            attributes: ["name"],
            raw: true,
          })
        : employee?.city,
      employee?.empType
        ? EmploymentType.findOne({
            where: {
              id: employee.empType,
              tenantId,
              status: "active",
            },
            attributes: ["name"],
            raw: true,
          })
        : Promise.resolve(null),
      employee?.reportingPersonId
        ? empPersonal.findOne({
            where: {
              id: employee.reportingPersonId,
              tenantId,
            },
            attributes: ["id", "firstName", "lastName"],
            raw: true,
          })
        : Promise.resolve(null),
    ]);

    const empAttendance = await attendance.findOne({
      where: {
        employeeId: employee.id,
        tenantId,
        ...(empBranchId ? { branchId: empBranchId } : {}),
        date: moment().format("YYYY-MM-DD"),
      },
      order: [["createdAt", "desc"]],
      raw: true,
    });

    const roleKey = String(employee?.role || "").toLowerCase().trim();
    const roleLabelMap = {
      manager: "Manager",
      director: "Director",
      teamleader: "Team Lead",
      team_leader: "Team Lead",
      project_manager: "Project Manager",
      employee: "Employee",
      hr: "HR",
    };
    const designationName =
      designation?.name ||
      roleLabelMap[roleKey] ||
      (roleKey ? roleKey.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) : null);
    const reportingPersonName = reportingPerson
      ? `${reportingPerson.firstName || ""} ${reportingPerson.lastName || ""}`.trim()
      : null;

    // Merge response
    const data = {
      ...employee,
      bank_account,
      department: department?.name || null,
      designation: employee?.role == 'teamLeader' ? 'team lead' : designationName || designation?.name || null,
      designation_name: designation?.name || designationName || null,
      state: isStateInt ? (state?.name || null) : (employee?.state || null),
      country: isCountryInt ? (country?.name || null) : (employee?.country || null),
      city: isCityInt ? (city?.name || null) : (employee?.city || null),
      empType: employmentType?.name || null,
      //  check_in_flag:  false ,
      // check_out_flag: true ,
      check_in_time: empAttendance?.check_in_time ?? "",
      check_out_time: empAttendance?.check_out_time ?? "",
      profileImage: (employee?.profileImage && String(employee.profileImage).trim()) || (empAttendance?.profileImage && String(empAttendance.profileImage).trim()) || "",
      reportingPersonName: reportingPersonName || null,
    };

    return Helper.response(
      true,
      "Employee Details Found Successfully!",
      data,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching employee details:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

exports.getAppLeaveTypes = async (req, res) => {
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  if (!tenantId) {
    return Helper.response(false, "TenantId is required!", {}, res, 200);
  }

  try {
    const leaveTypes = await leaveMaster.findAll({
      where: { branchId, tenantId },
    });
    const data = [];
    leaveTypes.map((r) => {
      const value = {
        value: r.id,
        label: r.leaveName,
        leaveCode: r.leaveCode,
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

exports.EmployeeLeaveList = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const employeeId = req.users?.id;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  if (!tenantId) {
    return Helper.response(false, "User Not Found", [], res, 404);
  }

  try {
    const currentYear = new Date().getFullYear();

    const leaveStatusCount = await leave_application.findAll({
      attributes: ["status", [fn("SUM", col("days")), "totalDays"]],
      where: { tenantId, employeeId, branchId },
      group: ["status"],
      raw: true,
    });

    const LeaveMaster = await leaveMaster.findAll({
      where: { tenantId, branchId },
      raw: true,
      order: [["leaveName", "asc"]],
    });

    const leaveData = await Promise.all(
      LeaveMaster.map(async (item) => {


        const isCompOff =
          String(item?.leaveCode || "").toLowerCase().startsWith("co") ||
          String(item?.leaveName || "").toLowerCase().includes("comp");

          if (isCompOff) {
            const compOffRecords = await comp_off.findAll({
              where: {
                tenantId,
                employeeId,
                branchId,
                approval_status: "approved",
              },
              raw: true,
            });
          
            const total_leave = compOffRecords.reduce(
              (s, r) => s + Number(r.totalDays || 0),
              0,
            );
          
            const usedRows = await leave_application.findAll({
              attributes: [[fn("SUM", col("days")), "totalDays"]],
              where: {
                tenantId,
                employeeId,
                branchId,
                leaveTypeId: item.id,
                status: "approved",
              },
              raw: true,
            });
            const used_leave = Number(usedRows?.[0]?.totalDays || 0);
            const available_leave = Math.max(total_leave - used_leave, 0);
          
            return {
              name: item?.leaveName,
              code: item?.leaveCode,
              type: "comp-off",
              available_leave,
              used_leave,
              total_leave,
            };
          }
        const isRestricted =
        String(item?.leaveCode || "").toLowerCase().startsWith("rh") ||
        String(item?.leaveName || "").toLowerCase().includes("restricted");
      
      if (isRestricted) {
        // 1) Restricted HolidayType id
        const rhTypes = await HolidayType.findAll({
          where: {
            tenantId,
            branchId,
            status: "active",
            name: { [Op.iLike]: "%restricted%" }, // Postgres; MySQL: use Op.like + LOWER()
          },
          attributes: ["id"],
          raw: true,
        });
        const rhTypeIds = rhTypes.map((t) => t.id);
      
        // 2) Total from holiday table (current year)
        let total_leave = 0;
        if (rhTypeIds.length) {
          total_leave = await holiday.count({
            where: {
              tenantId,
              branchId,
              status: "active",
              holiday_type: { [Op.in]: rhTypeIds },
              [Op.and]: sequelize.where(
                sequelize.fn("DATE_PART", "year", col("date")),
                currentYear,
              ),
            },
          });
        }
        // Used = approved RH/restricted applications in the current calendar year
        // (not current month — RH balance is yearly and unused days expire at year-end)
        const yearStart = moment().startOf("year").format("YYYY-MM-DD");
        const yearEnd = moment().endOf("year").format("YYYY-MM-DD");
        const usedRows = await leave_application.findAll({
          attributes: [[fn("SUM", col("days")), "totalDays"]],
          where: {
            tenantId,
            employeeId,
            branchId,
            leaveTypeId: item.id,
            status: "approved",
            fromDate: { [Op.between]: [yearStart, yearEnd] },
          },
          raw: true,
        });
        const used_leave = Number(usedRows?.[0]?.totalDays || 0);
        const allowedPerYear = Number(item?.allowedPerYear || 0);
        const available_leave =
          total_leave > 0
            ? Math.max(allowedPerYear - used_leave, 0)
            : 0;
        return {
          name: item?.leaveName,
          code: item?.leaveCode,
          available_leave,
          used_leave,
          total_leave,
          type: "restricted",
          allowed_days: allowedPerYear,
        };
      }
        const leavebal = await leave_balance.findOne({
          where: {
            tenantId,
            employeeId,
            leaveTypeId: item?.id,
            branchId,
            year: currentYear,
          },
          order: [["createdAt", "desc"]],
          raw: true,
        });

        const totalAssigned = Number(leavebal?.totalAssigned ?? 0);
        // const used = Number(leavebal?.usedLeaves ?? 0);
        const remaining = Number(leavebal?.remainingLeaves ?? 0);
        const carry = Number(leavebal?.carryForwarded ?? 0);
        const used = totalAssigned + carry - remaining;
        return {
          name: item?.leaveName,
          code: item?.leaveCode,
          available_leave: remaining,
          used_leave: used,
          total_leave: totalAssigned + carry || remaining + used,
          type: "leave",
        };
      }),
    );

    const responseData = {
      leaveBalances: leaveData,
      appliedLeaveSummary: leaveStatusCount,
    };

    return Helper.response(
      true,
      "Leave List Found Successfully!",
      responseData,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching employee leave list:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

/** Logged-in user's leaves filtered by leave type and status (pending / cancel / recommend). */
exports.statusWiseLeaveList = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const employeeId = req.users?.id;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  if (!tenantId || !employeeId) {
    return Helper.response(false, "User Not Found", [], res, 404);
  }

  const statusInput = String(req.body?.status || "").trim().toLowerCase();

  if (!statusInput) {
    return Helper.response(false, "status is required", [], res, 400);
  }

  const statusMap = {
    pending: ["pending"],
    recommend: ["recommended"],
    recommended: ["recommended"],
    cancel: ["rejected", "self_declined"],
    cancelled: ["rejected", "self_declined"],
    canceled: ["rejected", "self_declined"],
  };
  const statuses = statusMap[statusInput] || [statusInput];

  try {
    const leaves = await leave_application.findAll({
      where: {
        tenantId,
        employeeId,
        branchId,
        status: { [Op.in]: statuses },
      },
      order: [["appliedOn", "DESC"]],
      raw: true,
    });

    const leaveTypes = await leaveMaster.findAll({
      where: { tenantId },
      attributes: ["id", "leaveName", "leaveCode"],
      raw: true,
    });
    const leaveTypeMap = new Map(leaveTypes.map((lt) => [String(lt.id), lt]));

    const data = leaves.map((item) => {
      const leaveType = leaveTypeMap.get(String(item.leaveTypeId));
      return {
        ...item,
        leaveName: leaveType?.leaveName ?? null,
        leaveCode: leaveType?.leaveCode ?? null,
      };
    });

    return Helper.response(true, "Status wise leave list fetched", data, res, 200);
  } catch (error) {
    console.error("Error fetching status wise leave list:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};
//leaveList
// exports.EmployeeLeaveList = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const employeeId = req.users?.id;

//   const branchId = req.users && req.users.branchId;

//   if (!branchId || branchId == "null") {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }

//   if (!tenantId) {
//     return Helper.response(false, "User Not Found", [], res, 404);
//   }

//   try {
//     const leaveList = await LeaveBalance.findAll({
//       where: { tenantId, employeeId, branchId },
//       raw: true,
//       order: [["createdAt", "desc"]],
//       limit: 1,
//     });

//     if (leaveList.length == 0) {
//       return Helper.response(false, "No Leave present", [], res, 404);
//     }

//     // const totalLeave = leaveList.reduce(
//     //   (acc, curr) => acc + (Number(curr?.remainingLeaves) || 0),
//     //   0
//     // );

//     const leaveStatusCount = await leave_application.findAll({
//       attributes: ["status", [fn("SUM", col("days")), "totalDays"]],
//       where: { tenantId, employeeId, branchId },
//       group: ["status"],
//       raw: true,
//     });

//     const LeaveMaster = await leaveMaster.findAll({
//       where: { tenantId, branchId },
//       raw: true,
//       order: [["leaveName", "asc"]],
//     });

//     const leaveData = await Promise.all(
//       LeaveMaster.map(async (item) => {
//         const isCompOff =
//           String(item?.leaveCode || "").toLowerCase().startsWith("co") ||
//           String(item?.leaveName || "").toLowerCase().includes("comp");

//         if (isCompOff) {
//           const compOffRecords = await comp_off.findAll({
//             where: { tenantId, employeeId, branchId },
//             raw: true,
//           });
//           const total_leave = compOffRecords.reduce((s, r) => s + Number(r.totalDays || 0), 0);
//           const used_leave = compOffRecords.reduce((s, r) => s + Number(r.usedDays || 0), 0);
//           const available_leave = compOffRecords.reduce((s, r) => s + Number(r.remainingDays || 0), 0);
//           return {
//             name: item?.leaveName,
//             code: item?.leaveCode,
//             available_leave,
//             used_leave,
//             total_leave,
//           };
//         }

//         const leavebal = await leave_balance.findOne({
//           where: { tenantId, employeeId, leaveTypeId: item?.id, branchId },
//           order: [["createdAt", "desc"]],
//         });
//         return {
//           name: item?.leaveName,
//           code: item?.leaveCode,
//           available_leave: leavebal?.remainingLeaves ?? 0,
//           used_leave: leavebal?.usedLeaves ?? 0,
//           total_leave:
//             leavebal?.totalAssigned < leavebal?.remainingLeaves
//               ? (leavebal?.remainingLeaves ?? 0)
//               : (leavebal?.totalAssigned ?? 0),
//         };
//       }),
//     );

//     // const leaveData = await Promise.all(
//     //   leaveList.map(async (item) => {
//     //     const leaveName = await leaveMaster.findOne({
//     //       where: { id: item?.leaveTypeId, tenantId },
//     //     });
//     //     return {
//     //       name: leaveName?.leaveName,
//     //       code: leaveName?.leaveCode,
//     //       available_leave: item?.remainingLeaves,
//     //       total_leave: totalLeave,
//     //     };
//     //   })
//     // );

//     const responseData = {
//       leaveBalances: leaveData,
//       appliedLeaveSummary: leaveStatusCount,
//     };

//     return Helper.response(
//       true,
//       "Leave List Found Successfully!",
//       responseData,
//       res,
//       200,
//     );
//   } catch (error) {
//     console.error("Error fetching employee leave list:", error);
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

// exports.getAppAppliedLeaves = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const employeeId = req.users?.id;

//   try {
//     // // Get all employees reporting to this user
//     // const reportees = await empPersonal.findAll({
//     //   where: { reportingPersonId: employeeId },
//     //   attributes: ["id"],
//     //   raw: true,
//     //   order: [["createdAt", "asc"]],
//     // });

//     // // Extract only the IDs
//     // const reporteeIds = reportees.map((r) => r.id);

//     // if (reporteeIds.length === 0) {
//     //   return Helper.response(false, "no leave Record", [], res, 404);
//     // }

//     // Get applied leaves of those reportees
//     const appliedLeaves = await leave_application.findAll({
//       where: {
//         tenantId,
//         employeeId: employeeId,
//       },
//       order: [["appliedOn", "DESC"]],
//     });

//     // Format response
//     const all = await Promise.all(
//       appliedLeaves.map(async (r) => {
//         const employee = await empPersonal.findByPk(r.employeeId, {
//           attributes: ["firstName", "lastName", "email"],
//         });
//         const leaveType = await leaveMaster.findByPk(r.leaveTypeId);

//         return {
//           id: r.id,
//           employeeId: r.employeeId,
//           employeeName: `${employee?.firstName ?? ""} ${
//             employee?.lastName ?? ""
//           }`.trim(),
//           employeeEmail: employee?.email ?? null,
//           appliedOn: r.appliedOn,
//           reason: r.reason,
//           duration_type: r.duration_type,
//           duration_type_name:
//             r.duration_type === "full"
//               ? "Full Day"
//               : r.duration_type === "first_half"
//               ? "First Half"
//               : "Second Half",
//           fromDate: r.fromDate,
//           toDate: r.toDate,
//           days: r.days,
//           status: r.status,
//           leaveTypeId: r.leaveTypeId,
//           leaveName: leaveType?.leaveName ?? null,
//           leaveCode: leaveType?.leaveCode ?? null,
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
//         "No applied leaves found for your team.",
//         [],
//         res,
//         200
//       );
//     }
//   } catch (error) {
//     console.error("Error fetching applied leaves:", error);
//     return Helper.response(false, "Internal server error.", [], res, 500);
//   }
// };

exports.AppapplyForLeave = async (req, res) => {
  const {
    employeeId,
    leaveTypeId,
    fromDate,
    toDate,
    reason,
    duration_type = "full", // from duration type
    to_duration_type = "full", // to duration type
  } = req.body;

  // One id keeps the old single-credit apply. Several ids cover a multi-day leave.
  const rawCompOffId = req.body.compOffId;
  const compOffIds = [
    ...new Set(
      (Array.isArray(rawCompOffId) ? rawCompOffId : rawCompOffId ? [rawCompOffId] : [])
        .map((id) => String(id || "").trim())
        .filter(Boolean),
    ),
  ];
  const compOffId = compOffIds.length === 1 ? compOffIds[0] : compOffIds[0] ?? null;

  const tenantId = req.users && req.users.tenantId;
  const createdBy = req.users && req.users.id;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  if (!employeeId || !leaveTypeId || !tenantId) {
    return Helper.response(false, "Required fields missing", [], res, 200);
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
        {},
        res,
        200,
      );
    }

    const employee = await empPersonal.findOne({
      where: { id: employeeId, tenantId, branchId },
      attributes: ["id", "gender"],
      raw: true,
    });
    if (!employee) {
      return Helper.response(false, "Employee not found for this branch", {}, res, 200);
    }

    // Comp off is earned by working extra days, so gender on the leave type
    // must not block the application. Other leave types keep their rule.
    const compOffName = String(leaveType.leaveName || "").toLowerCase().replace(/[^a-z]/g, "");
    const compOffCode = String(leaveType.leaveCode || "").toLowerCase().replace(/[^a-z]/g, "");
    const isCompOffLeave =
      !!compOffId ||
      compOffName.includes("compoff") ||
      compOffCode === "co" ||
      compOffCode.includes("compoff");

    // genderRestriction: male | female | all
    const genderRule = String(leaveType.genderRestriction || "all").toLowerCase();
    if (genderRule !== "all" && !isCompOffLeave) {
      const empGender = String(employee.gender || "").toLowerCase();
      if (!empGender || empGender !== genderRule) {
        return Helper.response(
          false,
          `Leave type "${leaveType.leaveName}" is restricted to ${genderRule} employees only.`,
          {},
          res,
          200,
        );
      }
    }

    // applyBeforeDays: leave start must be at least N days from today (CL has 10 → same-day blocked)
    const applyBeforeDays = Number(leaveType.applyBeforeDays || 0);
    const leaveStart = fromDate || toDate;
    if (leaveStart && applyBeforeDays > 0) {
      const minApplyDate = moment().startOf("day").add(applyBeforeDays, "days");
      const startMom = moment(leaveStart, "YYYY-MM-DD").startOf("day");
      if (!startMom.isValid()) {
        return Helper.response(false, "Invalid leave date", {}, res, 200);
      }
      if (startMom.isBefore(minApplyDate)) {
        return Helper.response(
          false,
          `Leave type "${leaveType.leaveName}" must be applied at least ${applyBeforeDays} day(s) in advance.`,
          {},
          res,
          200,
        );
      }
    }

    // RESTRICTED / RH leave: holiday.holiday_type → HolidayType.id (NOT leaveMaster.id)
    const isRestrictedLeave =
      String(leaveType.leaveCode || "").toLowerCase().startsWith("rh") ||
      String(leaveType.leaveName || "").toLowerCase().includes("restricted");

    if (isRestrictedLeave) {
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
          {},
          res,
          200,
        );
      }

      // fromDate must be an active Restricted holiday in holiday table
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
          {},
          res,
          200,
        );
      }
    }
   
    let days = moment(toDate).diff(moment(fromDate), "days") + 1;

    if (fromDate == toDate) {
      if (duration_type == "full") {
        days = 1;
      } else {
        days = 0.5;
      }
    } else {
      if (duration_type == "first_half" || duration_type == "second_half") {
        days -= 0.5;
      }

      if (
        to_duration_type == "first_half" ||
        to_duration_type == "second_half"
      ) {
        days -= 0.5;
      }
    }
    // Several earned dates: one leave row per credit, split across the requested dates.
    // A single compOffId still uses the original path below.
    if (compOffIds.length > 1) {
      const records = await comp_off.findAll({
        where: { id: { [Op.in]: compOffIds }, employeeId, tenantId, branchId },
      });
      const byId = new Map(records.map((row) => [String(row.id), row]));
      for (const id of compOffIds) {
        const row = byId.get(id);
        if (!row) {
          return Helper.response(false, "Comp-off record not found", {}, res, 200);
        }
        if (row.approval_status !== "approved") {
          return Helper.response(false, "Comp-off is not approved yet", {}, res, 200);
        }
        if (row.status == "used" || Number(row.remainingDays) <= 0) {
          return Helper.response(false, "Comp-off is already fully used", {}, res, 200);
        }
      }

      const start = moment(fromDate, "YYYY-MM-DD");
      const end = moment(toDate || fromDate, "YYYY-MM-DD");
      if (!start.isValid() || !end.isValid() || end.isBefore(start, "day")) {
        return Helper.response(false, "Invalid leave date", {}, res, 200);
      }
      const slices = [];
      for (let d = start.clone(); d.isSameOrBefore(end, "day"); d.add(1, "day")) {
        const isFirst = d.isSame(start, "day");
        const isLast = d.isSame(end, "day");
        let dur = "full";
        let units = 1;
        if (start.isSame(end, "day")) {
          if (duration_type === "first_half" || duration_type === "second_half") {
            dur = duration_type;
            units = 0.5;
          }
        } else if (isFirst && (duration_type === "first_half" || duration_type === "second_half")) {
          dur = duration_type;
          units = 0.5;
        } else if (isLast && (to_duration_type === "first_half" || to_duration_type === "second_half")) {
          dur = to_duration_type;
          units = 0.5;
        }
        slices.push({ date: d.format("YYYY-MM-DD"), days: units, duration: dur });
      }

      const pool = compOffIds.map((id) => ({
        id,
        remaining: Number(byId.get(id).remainingDays),
      }));
      const available = pool.reduce((sum, row) => sum + row.remaining, 0);
      if (available + 1e-9 < days) {
        return Helper.response(
          false,
          `Insufficient comp-off balance. Available: ${available} day(s), Requested: ${days} day(s)`,
          {},
          res,
          200,
        );
      }

      const assignments = [];
      for (const slice of slices) {
        const credit = pool.find((row) => row.remaining + 1e-9 >= slice.days);
        if (!credit) {
          return Helper.response(
            false,
            "Selected comp-off dates do not cover each leave day. Pick credits with enough balance.",
            {},
            res,
            200,
          );
        }
        credit.remaining = Math.round((credit.remaining - slice.days) * 10) / 10;
        const prev = assignments[assignments.length - 1];
        const continues =
          prev &&
          prev.compOffId === credit.id &&
          moment(slice.date).diff(moment(prev.toDate), "days") === 1 &&
          prev.to_duration_type === "full" &&
          slice.duration === "full";
        if (continues) {
          prev.toDate = slice.date;
          prev.days = Math.round((prev.days + slice.days) * 10) / 10;
          prev.to_duration_type = slice.duration;
        } else {
          assignments.push({
            compOffId: credit.id,
            fromDate: slice.date,
            toDate: slice.date,
            days: slice.days,
            duration_type: slice.duration,
            to_duration_type: slice.duration,
          });
        }
      }

      for (const item of assignments) {
        const existsLeave = await leave_application.findOne({
          where: {
            employeeId,
            leaveTypeId,
            fromDate: item.fromDate,
            toDate: item.toDate,
            duration_type: item.duration_type,
            to_duration_type: item.to_duration_type,
            days: item.days,
            branchId,
            tenantId,
            status: { [Op.ne]: "self_declined" },
            compOffId: item.compOffId,
          },
        });
        if (existsLeave) {
          return Helper.response(false, "Data Already Exists", {}, res, 200);
        }
      }

      const initialStatus = leaveType.requiresApproval === false ? "approved" : "pending";
      const created = [];
      for (const item of assignments) {
        const leaveApplication = await leave_application.create({
          employeeId,
          leaveTypeId,
          fromDate: item.fromDate,
          toDate: item.toDate,
          duration_type: item.duration_type,
          to_duration_type: item.to_duration_type,
          days: item.days,
          reason,
          tenantId,
          compOffId: item.compOffId,
          branchId,
          createdBy,
          status: initialStatus,
        });
        created.push(leaveApplication);
        const creditRow = byId.get(item.compOffId);
        const newUsed = Number(creditRow.usedDays) + item.days;
        const newRemaining = Number(creditRow.remainingDays) - item.days;
        creditRow.usedDays = newUsed;
        creditRow.remainingDays = newRemaining;
        await comp_off.update(
          {
            usedDays: newUsed,
            remainingDays: newRemaining,
            status: newRemaining <= 0 ? "used" : "active",
          },
          { where: { id: item.compOffId } },
        );
        await writeAudit({
          req,
          actionType: "LEAVE_CREATE",
          referenceId: leaveApplication.id,
          employeeId,
          oldValue: null,
          newValue: leaveApplication,
          remarks: `Leave applied (${leaveType.leaveName}/${leaveType.leaveCode})`,
        });
      }

      try {
        const { notifyManagerOnLeaveApply } = require("./headerNotifications");
        await notifyManagerOnLeaveApply({
          employeeId,
          tenantId,
          branchId,
          leaveLabel: leaveType.leaveName || leaveType.leaveCode || "leave",
          days,
        });
      } catch (pushErr) {
        console.error("Leave apply push notify failed:", pushErr?.message || pushErr);
      }

      return Helper.response(
        true,
        "Leave application submitted successfully.",
        created,
        res,
        200,
      );
    }

    // =============================================
    // COMP-OFF VALIDATION (only when compOffId sent)
    // =============================================
    if (compOffId) {
      const compOffRecord = await comp_off.findOne({
        where: { id: compOffId, employeeId, tenantId, branchId },
      });

      if (!compOffRecord) {
        return Helper.response(false, "Comp-off record not found", {}, res, 200);
      }
      if (compOffRecord.approval_status !== "approved") {
        return Helper.response(false, "Comp-off is not approved yet", {}, res, 200);
      }
      if (compOffRecord.status == "used") {
        return Helper.response(false, "Comp-off is already fully used", {}, res, 200);
      }
      // if (compOffRecord.status === "expired") {
        // return Helper.response(false, "Comp-off has expired", {}, res, 200);
      // }
      // if (compOffRecord.expiryDate && moment().isAfter(moment(compOffRecord.expiryDate), "day")) {
      //   return Helper.response(false, "Comp-off has expired", {}, res, 200);
      // }
      if (Number(compOffRecord.remainingDays) < days) {
        return Helper.response(
          false,
          `Insufficient comp-off balance. Available: ${compOffRecord.remainingDays} day(s), Requested: ${days} day(s)`,
          {},
          res,
          200,
        );
      }
    }

    const existsLeave = await leave_application.findOne({
      where: {
        employeeId,
        leaveTypeId,
        fromDate,
        toDate,
        duration_type,
        to_duration_type,
        days,
        branchId,
        tenantId,
        status: { [Op.ne]: "self_declined" },
        ...(compOffId ? { compOffId } : {}),
      },
    });
    if (existsLeave) {
      return Helper.response(false, "Data Already Exists", {}, res, 200);
    }

    const initialStatus = leaveType.requiresApproval === false ? "approved" : "pending";

    const leaveApplication = await leave_application.create({
      employeeId,
      leaveTypeId,
      fromDate,
      toDate,
      duration_type,
      to_duration_type,
      days,
      reason,
      tenantId,
      compOffId: compOffId ?? null,
      branchId,
      createdBy,
      status: initialStatus,
    });

    await writeAudit({
      req,
      actionType: "LEAVE_CREATE",
      referenceId: leaveApplication.id,
      employeeId,
      oldValue: null,
      newValue: leaveApplication,
      remarks: `Leave applied (${leaveType.leaveName}/${leaveType.leaveCode})`,
    });

    // =============================================
    // UPDATE COMP-OFF BALANCE after leave applied
    // =============================================
    if (compOffId) {
      const compOffRecord = await comp_off.findOne({ where: { id: compOffId } });
      const newUsed = Number(compOffRecord.usedDays) + days;
      const newRemaining = Number(compOffRecord.remainingDays) - days;
      await comp_off.update(
        {
          usedDays: newUsed,
          remainingDays: newRemaining,
          status: newRemaining <= 0 ? "used" : "active",
        },
        { where: { id: compOffId } },
      );
    }

    // Push notify reporting manager (FCM)
    try {
      const { notifyManagerOnLeaveApply } = require("./headerNotifications");
      const leaveTypeRow = await leaveMaster.findByPk(leaveTypeId, {
        attributes: ["leaveName", "leaveCode"],
        raw: true,
      });
      await notifyManagerOnLeaveApply({
        employeeId,
        tenantId,
        branchId,
        leaveLabel: leaveTypeRow?.leaveName || leaveTypeRow?.leaveCode || "leave",
        days,
      });
    } catch (pushErr) {
      console.error("Leave apply push notify failed:", pushErr?.message || pushErr);
    }

    return Helper.response(
      true,
      "Leave application submitted successfully.",
      leaveApplication,
      res,
      200,
    );
  } catch (error) {
    console.error("Error applying for leave:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.getAppliedLeaves = async (req, res) => {
  const tenantId = req.users && req.users.tenantId;
  const employeeId = req.users && req.users.id;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  try {
    const appliedLeaves = await leave_application.findAll({
      where: { tenantId, branchId },
      order: [["appliedOn", "DESC"]],
      raw: true,
    });

    const all = await Promise.all(
      appliedLeaves.map(async (r) => {
        const employee = await empPersonal.findByPk(r.employeeId, {
          attributes: ["firstName", "lastName", "email"],
        });
        const leaveType = await leaveMaster.findByPk(r.leaveTypeId);
        return {
          leaveTypeId: r?.leaveTypeId,
          id: r?.id,
          employeeId: r?.employeeId,
          employeeName: `${employee?.firstName} ${employee?.lastName}`,
          employeeEmail: employee?.email,
          appliedOn: r.appliedOn,
          reason: r.reason,
          duration_type_name:
            r?.duration_type === "full"
              ? "Full Day"
              : r?.duration_type == "first_half"
                ? "First Half"
                : "Second Half",
          duration_type: r?.duration_type,
          fromDate: r.fromDate,
          toDate: r.toDate,
          days: r.days,
          status: r.status,
          to_duration_type: r?.to_duration_type,
          leaveName: leaveType.leaveName,
          leaveCode: leaveType.leaveCode,
          createdAt: Helper.dateFormat(r.createdAt),
        };
      }),
    );
    if (all.length > 0) {
      return Helper.response(
        true,
        "Applied leaves fetched successfully.",
        all,
        res,
        200,
      );
    } else {
      return Helper.response(
        false,
        "No applied leaves found for this employee.",
        [],
        res,
        404,
      );
    }
  } catch (error) {
    console.error("Error fetching applied leaves:", error);
    return Helper.response(false, "Internal server error.", [], res, 500);
  }
};
exports.AppupdatedApplyLeaveStatus = async (req, res) => {
  let { id, status, reason } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const role = req.users && req.users.role;
  try {
    const branchId = req.users && req.users.branchId;
    const accessibleBranchIds = Helper.getAccessibleBranchIds(req.users);
    const branchAccessRole = Helper.isBranchAccessRole(req.users);

    if (!branchAccessRole && (!branchId || branchId == "null")) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    const existingLeave = await leave_application.findOne({ where: { id } });
    if (!existingLeave) {
      return Helper.response(false, "Leave application not found", {}, res, 404);
    }
    // Use leave's own branch for balance; validate assigned-branch access
    const leaveBranchId = existingLeave.branchId || branchId;
    if (branchAccessRole) {
      if (!accessibleBranchIds.length) {
        return Helper.response(false, "No branch access assigned", {}, res, 200);
      }
      if (leaveBranchId && !accessibleBranchIds.map(String).includes(String(leaveBranchId))) {
        return Helper.response(false, "No access to this branch leave", {}, res, 403);
      }
    }
    // Team leader / project manager can only recommend or reject — not approve
    if ((role == "teamLeader" || role == "project_manager") && status == "approved") {
      return Helper.response(false, "You are not allowed to approve leave. You can only recommend.", {}, res, 403);
    }
    const oldLeave = toPlain(existingLeave);
    let { employeeId, leaveTypeId, days, appliedOn } = existingLeave;
    const year = new Date(appliedOn).getFullYear();
    const leaveBalances = await LeaveBalance.findOne({
      where: {
        tenantId,
        leaveTypeId: leaveTypeId,
        employeeId: employeeId,
        year,
        branchId: leaveBranchId,
      },
    });
    // if (!leaveBalances) {
    //   return Helper.response(false, "Assigned Leave First", [], res, 400);
    // }

    existingLeave.status = status;
    existingLeave.reason = reason || leaveBalances?.reason;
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

    // if(req.users.role=='manager'){
    //  existingLeave.approverId = req.users && req.users.id;
    // }else{

    // }

    let remainingLeaves;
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

      if (status == "approved") {
        const fromDate = new Date(existingLeave.fromDate);
        const fromMonth = fromDate.getMonth() + 1;
        const fromYear = fromDate.getFullYear();
        const leaveDays = Number(existingLeave.days || 0);

        const balanceRecord = await LeaveBalance.findOne({
          where: { tenantId, branchId: leaveBranchId, leaveTypeId: existingLeave.leaveTypeId, employeeId: existingLeave.employeeId, year: fromYear, month: fromMonth },
        });
        // if (balanceRecord) {
        //   const newUsed = Number(balanceRecord.usedLeaves || 0) + leaveDays;
        //   const newRemaining = Math.max(Number(balanceRecord.remainingLeaves || 0) - leaveDays, 0);
        //   // await LeaveBalance.update(
        //   //   { usedLeaves: newUsed.toFixed(1), remainingLeaves: newRemaining.toFixed(1), updatedBy: req.users?.id },
        //   //   { where: { id: balanceRecord.id } },
        //   // );
        // }

        // Comp-off balance is deducted at salary generate (same as regular leave_balance).
        // Deducting here as well caused double deduction on Generate Salary.
        // if (existingLeave.compOffId) {
        //   const compOffRecord = await comp_off.findOne({ where: { id: existingLeave.compOffId } });
        //   if (compOffRecord) {
        //     const newUsed = Number(compOffRecord.usedDays || 0) + leaveDays;
        //     const newRemaining = Math.max(Number(compOffRecord.remainingDays || 0) - leaveDays, 0);
        //     await comp_off.update(
        //       { usedDays: newUsed.toFixed(1), remainingDays: newRemaining.toFixed(1), status: newRemaining <= 0 ? "used" : "active" },
        //       { where: { id: existingLeave.compOffId } },
        //     );
        //   }
        // }
    

      }
      // Fetch user device token
      // const deviceInfo = await empPersonal.findOne({
      //   where: { id: employeeId },
      //   raw: true,
      // });
  
      // // If user has FCM token, send push notification
      // if (deviceInfo?.deviceToken) {
      //   const leaveCount = data.length;
      //   // await Helper.sendNotification(
      //   //   deviceInfo.deviceId,
      //   //   "Leave Approval Updates",
      //   //   `${leaveCount} leave(s) have been approved in your team.`
      //   // );
      //   const response = await Helper.sendNotification(
      //     deviceInfo.deviceToken,
      //     "Leave Approval Updates",
      //     `${leaveCount} leave(s) have been approved in your team.`,
      //   );
      //   // console.log(response, "response");
      // }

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

exports.AppgetHolidayList = async (req, res) => {
  try {
    const currentYear = new Date().getFullYear();
    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    const holidayData = await holiday.findAll({
      where: {
        tenantId: req.users?.tenantId,
        branchId,
        status: "active",
        [Op.and]: sequelize.where(
          sequelize.fn("DATE_PART", "year", col("date")),
          currentYear,
        ),
      },
      attributes: [
        "id",
        "holiday_type",
        "holiday_name",
        "date",
        "doc_type",
        "image",
        "status",
        [fn("TO_CHAR", col("updatedAt"), "YYYY-MM-DD HH24:MI:SS"), "updatedAt"],
        [fn("TO_CHAR", col("createdAt"), "YYYY-MM-DD HH24:MI:SS"), "createdAt"],
        "createdBy",
      ],
      order: [["date", "desc"]],
      raw: true,
    });

    const data = await Promise.all(
      holidayData.map(async (item) => {
        const holidayname = await HolidayType.findOne({
          where: {
            id: item?.holiday_type,
          },
        });
        return {
          ...item,
          holiday_type_name: holidayname?.name,
        };
      }),
    );

    return Helper.response(true, "Record Found Successfully!", data, res, 200);
  } catch (err) {
    console.error("Error fetching Holiday:", err);
    return Helper.response(false, err?.message, [], res, 500);
  }
};

exports.AppgetBillDetails = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    const employeeId = req.users?.id;
    const { year, month } = req.body;
    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, "TenantId is required", [], res, 400);
    }

    if (!year || !month) {
      return Helper.response(false, "Year ,Month are  required", [], res, 400);
    }
    const totalSalary = await bills.findOne({
      where: {
        month,
        year,
        tenantId,
        employeeId,
        branchId,
      },
    });

    // Get salary records from bill_info
    const getSalaryData = await bill_info.findAll({
      where: {
        employeeId,
        month,
        year,
        tenantId,
        branchId,
      },
      raw: true,
      order: [["createdAt", "desc"]],
    });

    const data = await Promise.all(
      getSalaryData.map(async (item) => {
        const basics = await Basic.findOne({
          where: { tenantId, id: item.pay_component_id, branchId },
          raw: true,
        });

        const allowances = await Allowance.findOne({
          where: { tenantId, id: item.pay_component_id, branchId },
          raw: true,
        });

        const deductions = await deduction.findOne({
          where: { tenantId, id: item.pay_component_id, branchId },
          raw: true,
        });

        return {
          ...item,
          name:
            item.pay_code == "PAY"
              ? basics
                ? basics?.name
                : allowances?.name
              : deductions?.name,
          finalAmount: item.amount,
        };
      }),
    );

    if (data.length == 0) {
      return Helper.response(
        false,
        "No active salary components found",
        [],
        res,
        404,
      );
    }

    const EarningArr = data.filter((item) => item.pay_code == "PAY");
    const DeductionArr = data.filter((item) => item.pay_code == "DED");

    const FinalData = {
      EarningArr,
      DeductionArr,
      totalSalary,
    };

    return Helper.response(
      true,
      "Active Salary Components",
      FinalData,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching salary components:", error);
    return Helper.response(false, "Internal Server Error", [], res, 500);
  }
};

exports.PrintBill = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const employeeId = req.users?.id;
    const { year, month } = req.body;
    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    // Company logo (Tenant.image) when it is PNG/JPG (pdfmake formats), else the default logo
    let logoPath = path.join(__dirname, "../../../logo-quaere.png");
    const logoTenant = tenantId
      ? await Tenant.findByPk(tenantId, { attributes: ["image", "imageDark"], raw: true })
      : null;
    const logoFile = Tenant.lightLogoFile(logoTenant);
    if (logoFile && /\.(png|jpe?g)$/i.test(logoFile)) {
      const companyLogoPath = path.join(__dirname, "../../../upload", path.basename(logoFile));
      if (fs.existsSync(companyLogoPath)) logoPath = companyLogoPath;
    }
    // Read and convert to base64
    const logoBase64 = fs.readFileSync(logoPath).toString("base64");
    const logo = (/\.jpe?g$/i.test(logoPath) ? "data:image/jpeg;base64," : "data:image/png;base64,") + logoBase64;
    if (!tenantId) {
      return Helper.response(false, "TenantId is required", [], res, 400);
    }
    if (!year || !month) {
      return Helper.response(false, "Year, Month are required", [], res, 400);
    }

    const employee = await empPersonal.findOne({
      where: { id: employeeId, branchId },
      raw: true,
    });
    if (!employee) {
      return Helper.response(false, "Employee not found", [], res, 404);
    }
    const designation = await Designation.findOne({
      where: {
        id: employee?.designationId,
        branchId,
      },
    });
    const getSalaryData = await bill_info.findAll({
      where: { employeeId, month, year, tenantId, branchId },
      raw: true,
      order: [["createdAt", "desc"]],
    });

    if (!getSalaryData.length) {
      return Helper.response(
        false,
        "No active salary components found",
        [],
        res,
        404,
      );
    }

    const tenant = await Tenant.findOne({
      where: { id: tenantId },
      attributes: ["companyName", "companyAddress", "image"],
      raw: true,
    });
    const companyName =
      tenant?.companyName || "Quaere Etechnologies Pvt Ltd";
    const companyAddress =
      (tenant?.companyAddress && String(tenant.companyAddress).trim()) ||
      "7th Floor, Cyber Tower, Pickup Road, Vibhuti Khand, Gomti Nagar, Lucknow-226010";

    const data = await Promise.all(
      getSalaryData.map(async (item) => {
        const basics = await Basic.findOne({
          where: { tenantId, id: item.pay_component_id, branchId },
          raw: true,
        });
        const allowances = await Allowance.findOne({
          where: { tenantId, id: item.pay_component_id, branchId },
          raw: true,
        });
        const deductions = await deduction.findOne({
          where: { tenantId, id: item.pay_component_id, branchId },
          raw: true,
        });

        return {
          ...item,
          name:
            item.pay_code === "PAY"
              ? basics
                ? basics.name
                : allowances?.name
              : deductions?.name,
          finalAmount: item.amount,
        };
      }),
    );

    const earnings = data.filter((d) => d.pay_code === "PAY");
    const deductionsData = data.filter((d) => d.pay_code === "DED");
    // Pay Period follows the salary month and year of this payslip.
    const payMonth = Number(month);
    const payYear = Number(year);
    const payPeriod =
      Number.isInteger(payMonth) && payMonth >= 1 && payMonth <= 12 && Number.isInteger(payYear) && payYear > 0
        ? `01/${String(payMonth).padStart(2, "0")}/${payYear} - ${String(new Date(payYear, payMonth, 0).getDate()).padStart(2, "0")}/${String(payMonth).padStart(2, "0")}/${payYear}`
        : "";

    // const grossSalary = earnings.reduce(
    //   (sum, e) => sum + parseFloat(e.finalAmount),
    //   0,
    // );
    // const totalDeductions = deductionsData.reduce(
    //   (sum, d) => sum + parseFloat(d.finalAmount),
    //   0,
    // );
    // const netSalary = grossSalary - totalDeductions;

    const grossSalary = Math.round(
      earnings.reduce((sum, e) => sum + parseFloat(e.finalAmount || 0), 0)
    );
    const totalDeductions = Math.round(
      deductionsData.reduce((sum, d) => sum + parseFloat(d.finalAmount || 0), 0)
    );
    const netSalary = Math.round(grossSalary - totalDeductions);
    // display helpers → always *.00
    const fmt = (n) => Number(n).toFixed(2);

    //  Create Earnings vs Deductions Table
    const maxRows = Math.max(earnings.length, deductionsData.length);
    const tableBody = [
      [
        { text: "Earnings", style: "tableHeader" },
        { text: "Amount", style: "tableAmountHeader" },
        { text: "Deductions", style: "tableHeader" },
        { text: "Amount", style: "tableAmountHeader" },
      ],
    ];

    for (let i = 0; i < maxRows; i++) {
      const earning = earnings[i];
      const deduction = deductionsData[i];
      tableBody.push([
        earning ? { text: earning.name } : "",
        earning ? { text: earning.finalAmount, alignment: "right" } : "",
        deduction ? { text: deduction.name } : "",
        deduction ? { text: deduction.finalAmount, alignment: "right" } : "",
      ]);
    }

    tableBody.push([
      { text: "Gross Salary", bold: true },
      {
        // text: `${employee.currency || "INR"} ${grossSalary.toFixed(2)}`,
        text: `${employee.currency || "INR"} ${fmt(grossSalary)}`,
        bold: true,
        alignment: "right",
      },
      { text: "Total Deductions", bold: true },
      {
        // text: `${employee.currency || "INR"} ${totalDeductions.toFixed(2)}`,
        text: `${employee.currency || "INR"} ${fmt(totalDeductions)}`,
        bold: true,
        alignment: "right",
      },
    ]);

    tableBody.push([
      { text: ``, colSpan: 2, fillColor: "#f0f0f0" },
      {},
      { text: "NET Salary", bold: true, fillColor: "#f0f0f0" },
      {
        // text: `${employee.currency || "INR"} ${netSalary.toFixed(2)}`,
        text: `${employee.currency || "INR"} ${fmt(netSalary)}`,
        bold: true,
        alignment: "right",
        fillColor: "#f0f0f0",
      },
    ]);

    tableBody.push([
      {
        colSpan: 4,
        alignment: "left",
        fillColor: "#f0f0f0",
        stack: [
          {
            columns: [
              {
                text: "NET Salary (In Words):",
                bold: true,
                alignment: "left",
                italics: true,
              },
              {
                // text: Helper.convertNumberToWords(Math.floor(netSalary)).toUpperCase(),
                text: Helper.convertNumberToWords(netSalary).toUpperCase(),
                alignment: "right",
                bold: true,
                italics: true,
              },
            ],
          },
        ],
      },
      {},
      {},
      {},
    ]);

    const docDefinition = {
      content: [
        { image: logo, width: 140, alignment: "left" },
        {
          columns: [
            { text: companyName, style: "header" },
            {
              text: "PAY SLIP",
              bold: true,
              alignment: "right",
              color: "#005495",
            },
          ],
        },
        {
          text: companyAddress,
          alignment: "left",
          fontSize: 10,
          margin: [0, 0, 0, 10],
        },

        {
          canvas: [
            { type: "line", x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1 },
          ],
          margin: [0, 0, 0, 10],
        },

        // Employee Heading (Net Pay)
        {
          style: "tableExample",
          table: {
            widths: ["50%", "50%"],
            body: [
              [
                { text: "Employee Details", fontSize: 10 },
                {
                  columns: [
                    { text: "Net Pay", fontSize: 10 },
                    {
                      text: `${employee.currency || "INR"} ${netSalary.toFixed(
                        0,
                      )}`,
                      fontSize: 10,
                      alignment: "right",
                      color: "#005495",
                      bold: true,
                    },
                  ],
                },
              ],
            ],
          },
        },

        // Employee Details Block
        {
          style: "tableExample",
          table: {
            widths: ["50%", "50%"],
            body: [
              [{ text: `Month : ${month}` }, { text: `Year : ${year}` }],
              [
                {
                  text: `Employee Name : ${
                    `${employee?.firstName} ${employee?.lastName}` || "NA"
                  }`,
                },
                 { text: "" },
                // { text: `Department : ${employee.department || "NA"}` },
              ],
              [
                { text: `Employee Code : ${employee.empCode || "NA"}` },
                { text: `E-mail ID : ${employee.email || "NA"}` },
              ],
              [
                { text: `Contact No : ${employee.mobile || "NA"}` },
                { text: `Pay Period : ${payPeriod}` },
              ],
              [
                { text: `UAN No.: ${employee.uan_no || "NA"}` },
                { text: `ESIC No.: ${employee.esic_no || "NA"}` },
              ],
              [
                { text: `Designation : ${designation?.name || "NA"}` },
                { text: "" },
              ],
            ],
          },
        },

        // Earnings vs Deductions Table
        {
          style: "tableExample",
          table: { widths: ["*", "auto", "*", "auto"], body: tableBody },
          layout: {
            fillColor: (rowIndex) => (rowIndex === 0 ? "#f2f2f2" : null),
            hLineColor: () => "#000",
            vLineColor: () => "#000",
          },
        },
        {
          text: "This salary slip has been generated electronically by the system and does not require a signature.",
          alignment: "center",
          fontSize: 9,
          italics: true,
          color: "#555555",
          margin: [0, 20, 0, 0],
        },
      ],
      styles: {
        header: { fontSize: 10, bold: true },
        tableExample: { margin: [0, 5, 0, 15], fontSize: 10 },
        tableHeader: { fontSize: 12, bold: true, fillColor: "#f0f0f0" },
        tableAmountHeader: {
          fontSize: 12,
          bold: true,
          alignment: "right",
          fillColor: "#f0f0f0",
        },
      },
    };
    const fileName = `payslip_${employee.empCode}_${month}_${year}.pdf`;
    const filePath = path.join(__dirname, "../../../uploads/pdfs", fileName);
    console.log(filePath);

    fs.mkdirSync(path.dirname(filePath), { recursive: true });

    // make sure folder exists
    // fs.mkdirSync(path.dirname(filePath), { recursive: true });

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    pdfDoc.pipe(fs.createWriteStream(filePath));
    pdfDoc.end();

    // return download URL
    const downloadUrl = `${base_url}/uploads/pdfs/${fileName}`;
    return Helper.response(
      true,
      "PDF generated successfully",
      { downloadUrl },
      res,
      200,
    );
  } catch (err) {
    console.error("Error generating payslip:", err);
    return Helper.response(false, err?.message, [], res, 500);
  }
};

// team leader leave maange

// exports.TeamLeaderLeaveList = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const employeeId = req.users?.id;

//   if (!tenantId) {
//     return Helper.response(false, "User Not Found", [], res, 404);
//   }

//   try {
//     // Get team employee IDs
//     const employees = await empPersonal.findAll({
//       where: {
//         reportingPersonId: employeeId,
//         status: "active",
//       },
//       attributes: ["id", "firstName", "lastName"],
//       raw: true,
//     });

//     const employeeIds = employees.map((item) => item.id);

//     const leaveStatusCount = await leave_application.findAll({
//       attributes: [
//         "id",
//         "employeeId",
//         "leaveTypeId",
//         "fromDate",
//         "toDate",
//         "duration_type",
//         "days",
//         "reason",
//         "status",
//       ],
//       where: {
//         tenantId,

//         employeeId: { [Op.in]: employeeIds },
//       },

//       raw: true,
//     });

//     const leaveData = await Promise.all(
//       leaveStatusCount.map(async (item) => {
//         const leaveName = await leaveMaster.findOne({
//           where: { id: item?.leaveTypeId, tenantId },
//         });
//         const employee = await empPersonal.findOne({
//           where: {
//             id: item?.employeeId,
//           },
//         });
//         return {
//           ...item,
//           name: leaveName?.leaveName,
//           code: leaveName?.leaveCode,
//           employeeName: `${employee?.firstName} ${employee?.lastName}`,
//         };
//       })
//     );

//     // const responseData = {
//     //   leaveBalances: leaveData,
//     //   appliedLeaveSummary: leaveStatusCount,
//     // };

//     return Helper.response(
//       true,
//       "Leave List Found Successfully!",
//       leaveData,
//       res,
//       200
//     );
//   } catch (error) {
//     console.error("Error fetching employee leave list:", error);
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

// //// Director leader leave maange

// exports.DirectorLeaveList = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const directorId = req.users?.id;

//   if (!tenantId) {
//     return Helper.response(false, "User Not Found", [], res, 404);
//   }

//   try {
//     const allEmployees = await empPersonal.findAll({
//       where: { reportingPersonId: directorId, tenantId, status: "active" },
//       attributes: ["id"],
//       raw: true,
//     });

//     const teamLeaderIds = allEmployees.map((e) => e.id);

//     const subordinateIds = await Helper.getAllSubordinates(
//       directorId,
//       tenantId
//     );

//     const teamLeaders = teamLeaderIds;
//     const employees = subordinateIds.filter((id) => !teamLeaders.includes(id));

//     const leaveApplications = await leave_application.findAll({
//       where: {
//         tenantId,
//         [Op.or]: [
//           { employeeId: { [Op.in]: teamLeaders } },
//           {
//             employeeId: { [Op.in]: employees },
//             status: "recommended",
//           },
//         ],
//       },
//       attributes: [
//         "id",
//         "employeeId",
//         "leaveTypeId",
//         "fromDate",
//         "toDate",
//         "duration_type",
//         "days",
//         "reason",
//         "status",
//         "approverId",
//       ],
//       raw: true,
//     });

//     const leaveData = await Promise.all(
//       leaveApplications.map(async (item) => {
//         const leaveName = await leaveMaster.findOne({
//           where: { id: item?.leaveTypeId, tenantId },
//           attributes: ["leaveName", "leaveCode"],
//         });

//         const employee = await empPersonal.findOne({
//           where: { id: item?.employeeId, tenantId },
//           attributes: ["firstName", "lastName"],
//         });
//         const employeeApprove = await empPersonal.findOne({
//           where: { id: item?.approverId, tenantId },
//           attributes: ["firstName", "lastName"],
//         });

//         return {
//           ...item,
//           leaveName: leaveName?.leaveName,
//           leaveCode: leaveName?.leaveCode,
//           employeeName: `${employee?.firstName} ${employee?.lastName}`,
//           approvedBy: `${employeeApprove?.firstName} ${employeeApprove?.lastName}`,
//         };
//       })
//     );

//     return Helper.response(
//       true,
//       "Director Leave List Found",
//       leaveData,
//       res,
//       200
//     );
//   } catch (error) {
//     console.error("Error fetching Director Leave List:", error);
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

// exports.notification = async (req, res) => {
//   try {
//     const { tenantId } = req.users;

//     if (!tenantId) {
//       return Helper.response(false, "User Not Found", [], res, 404);
//     }

//       // const deviceId = await empPersonal.findOne({
//       //   where: {
//       //     id: req.users.id,
//       //   },
//       // });
//        const data = await leave_application.findAll({
//         where:{
//           status:'approved'
//         },
//         raw:true,
//         order:[["createdAt","desc"]]
//        })

//       // const response = await Helper.sendNotification(
//       //   deviceId?.deviceIdPOS,
//       //   "New File Alert",
//       //   `New file Alert Raised ${data?.vehicleId}`
//       // );
//       // console.log(response, "response");

//       if(data.length>0){
//         return Helper.response(true,"data Found Succcessfully",data,res,200)
//       }else{
//         return Helper.response(false,"No data Found",[],res,200)
//       }

//   } catch (error) {
//     return Helper.response(false, error.message, {}, res, 500);
//   }
// };
exports.notification = async (req, res) => {
  try {
    // const { tenantId, id: userId, role } = req.users;
    const tenantId = req.users?.tenantId;
    const userId = req.users?.id;
    const role = req.users?.role; // e.g., 'employee', 'teamLeader', 'director'
    const status = req.body?.status || "pending";
    if (!tenantId) {
      return Helper.response(false, "User Not Found", [], res, 404);
    }

    const branchId = req.users && req.users.branchId;
    const accessibleBranchIds = Helper.getAccessibleBranchIds(req.users);

    const branchAccessRole = Helper.isBranchAccessRole(req.users);
    if (!branchAccessRole && (!branchId || branchId == "null")) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (branchAccessRole && !accessibleBranchIds.length) {
      return Helper.response(false, "No branch access assigned", {}, res, 200);
    }

    let employeeIds = [];
    let notifBranchWhere = branchId;
    const today = new Date().toISOString().split("T")[0];
    // Role-based logic
    if (role == "teamLeader" || role == "project_manager") {
      // Team Leader / Project Manager: own + reportees
      const reportees = await empPersonal.findAll({
        where: {
          reportingPersonId: userId,
          tenantId,
          branchId,
          status: "active",
        },
        attributes: ["id"],
        raw: true,
      });

      employeeIds = reportees.map((r) => r.id);
      employeeIds.push(userId); // include self
    } else if (branchAccessRole) {
      // Director / manager with assigned branches: all employees in those branches
      notifBranchWhere = { [Op.in]: accessibleBranchIds };
      const branchEmps = await empPersonal.findAll({
        where: {
          tenantId,
          branchId: notifBranchWhere,
          status: "active",
        },
        attributes: ["id"],
        raw: true,
      });
      employeeIds = [...new Set([...branchEmps.map((e) => e.id), userId])];
    } else if (role == "manager") {
      // Manager without branchIds: own + subordinates
      const subordinates = await Helper.getAllSubordinates(userId, branchId, tenantId);
      employeeIds = [...subordinates, userId]; // include self
    } else {
      employeeIds = [userId];
    }

    // Fetch approved leaves related to those employee IDs
    const data = await leave_application.findAll({
      where: {
        tenantId,
        branchId: notifBranchWhere,
        employeeId: { [Op.in]: employeeIds },
      },
      raw: true,
      order: [["createdAt", "desc"]],
    });
    const Attendacedata = await attendance.findAll({
      where: {
        tenantId,
        branchId: notifBranchWhere,
        employeeId: { [Op.in]: employeeIds },
        date: today,
      },
      raw: true,
      order: [["createdAt", "desc"]],
    });

    if (data.length == 0) {
      return Helper.response(false, "No data Found", [], res, 200);
    }

    // Fetch user device token
    const deviceInfo = await empPersonal.findOne({
      where: { id: userId },
      raw: true,
    });

    // If user has FCM token, send push notification
    if (deviceInfo?.deviceToken) {
      const leaveCount = data.length;
      // await Helper.sendNotification(
      //   deviceInfo.deviceId,
      //   "Leave Approval Updates",
      //   `${leaveCount} leave(s) have been approved in your team.`
      // );
      const response = await Helper.sendNotification(
        deviceInfo.deviceToken,
        "Leave Approval Updates",
        `${leaveCount} leave(s) have been approved in your team.`,
      );
      // console.log(response, "response");
    }

    // Prepare detailed data
    const finalData = await Promise.all(
      data.map(async (item) => {
        const leaveType = item?.leaveTypeId
          ? await leaveMaster.findOne({
              where: { id: item.leaveTypeId },
              raw: true,
            })
          : null;

        const approver = item?.approverId
          ? await empPersonal.findOne({
              where: { id: item.approverId },
              raw: true,
            })
          : null;

        const recommender = item?.recommendedId
          ? await empPersonal.findOne({
              where: { id: item.recommendedId },
              raw: true,
            })
          : null;

        const employee = item?.employeeId
          ? await empPersonal.findOne({
              where: { id: item.employeeId },
              raw: true,
            })
          : null;

        const creator = item?.createdBy
          ? await empPersonal.findOne({
              where: { id: item.createdBy },
              raw: true,
            })
          : null;

        const fullName = (p) =>
          p ? `${p.firstName || ""} ${p.lastName || ""}`.trim() : null;

        return {
          ...item,
          leaveType: leaveType?.leaveName ?? null,
          employeeName: fullName(employee),
          approvedBy: fullName(approver),
          recommendedBy: fullName(recommender),
          createdBy: fullName(creator),
          createdAt: Helper.dateFormat(item.createdAt),
          updatedAt: Helper.dateFormat(item.updatedAt),
        };
      }),
    );

    // Mark leave rows as read/unread from notification_reads (per user + status snapshot)
    const reads = await notification_reads.findAll({
      where: { userId, tenantId, refType: "leave" },
      attributes: ["refId", "status", "updatedAtSnapshot"],
      raw: true,
    });
    const normalizeSnap = (v) => String(v || "").split(",")[0].trim();
    // const readKey = (id, status, updatedAt) =>
    //   `${id}|${String(status || "").toLowerCase()}|${String(updatedAt || "")}`;
    const readKey = (id, status, updatedAt) =>
      `${id}|${String(status || "").toLowerCase()}|${normalizeSnap(updatedAt)}`;
    const readSet = new Set(
      reads.map((r) => readKey(r.refId, r.status, r.updatedAtSnapshot)),
    );
    const leavesWithRead = finalData.map((item) => ({
      ...item,
      isRead: readSet.has(readKey(item.id, item.status, item.updatedAt)),
    }));

    // Portal / feed: only unread leave notifications (+ today's attendance)
    // const unreadLeaves = leavesWithRead.filter((item) => !item.isRead);
    // const mergedData = [...unreadLeaves, ...Attendacedata];
    // ab:
    const mergedData = [...leavesWithRead, ...Attendacedata];

    return Helper.response(
      true,
      "Data Found Successfully",
      mergedData,
      res,
      200,
    );
  } catch (error) {
    console.error("Notification API Error:", error);
    return Helper.response(false, error.message, {}, res, 500);
  }
};

exports.getAppAppliedLeaves = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const userId = req.users?.id;
    const role = req.users?.role;
    let branchId = req.users?.branchId;
    const accessibleBranchIds = Helper.getAccessibleBranchIds(req.users);
    const branchAccessRole = Helper.isBranchAccessRole(req.users);
    let directorScopedBranchIds = null;

    if (!tenantId) {
      return Helper.response(false, "User Not Found", [], res, 404);
    }

    if (!branchAccessRole && (!branchId || branchId == "null")) {
      return Helper.response(false, "BranchId is required!", [], res, 400);
    }
    if (branchAccessRole && !accessibleBranchIds.length) {
      return Helper.response(false, "No branch access assigned", [], res, 400);
    }

    const { month, year } = req.body || {};

    let employeeIds = [];

    /* =====================================================
        ROLE BASED EMPLOYEE FILTERING
    ===================================================== */

    // if (role == "employee") {

    // }

    if (role == "teamLeader" || role == "project_manager") {
      const reportees = await empPersonal.findAll({
        where: {
          reportingPersonId: userId,
          tenantId,
          branchId,
          status: "active",
        },
        attributes: ["id"],
        raw: true,
      });

      employeeIds = reportees.map((e) => e.id);
      employeeIds.push(userId);
    } else if (branchAccessRole) {
      // Director / manager with assigned branches: all employees in those branches
      directorScopedBranchIds = Helper.resolveBranchScope(
        req.body?.branchId || "All",
        accessibleBranchIds,
      );
      if (!directorScopedBranchIds.length) {
        return Helper.response(false, "Branch not in access list", {}, res, 200);
      }

      const branchEmps = await empPersonal.findAll({
        where: {
          tenantId,
          branchId: { [Op.in]: directorScopedBranchIds },
          status: "active",
        },
        attributes: ["id"],
        raw: true,
      });

      employeeIds = [...new Set(branchEmps.map((e) => e.id))];
    } else if (role == "manager") {
      let directReportees;
      branchId = req.body.branchId ? req.body.branchId : branchId;
      if (branchId == "All") {
        directReportees = await empPersonal.findAll({
          where: {
            reportingPersonId: userId,
            tenantId,
            // branchId,
            status: "active",
          },
          attributes: ["id"],
          raw: true,
        });
      } else {
        branchId = req.body.branchId ? req.body.branchId : branchId;
        directReportees = await empPersonal.findAll({
          where: {
            reportingPersonId: userId,
            tenantId,
            branchId,
            status: "active",
          },
          attributes: ["id"],
          raw: true,
        });
      }

      // const directReportees = await empPersonal.findAll({
      //   where: {
      //     reportingPersonId: userId,
      //     tenantId,
      //     branchId,
      //     status: "active",
      //   },
      //   attributes: ["id"],
      //   raw: true,
      // });

      var teamLeaderIds = directReportees.map((e) => e.id);

      const subordinateIds = await Helper.getAllSubordinates(
        userId,
        branchId,
        tenantId,
      );

      var employeeSubordinates = subordinateIds.filter(
        (id) => !teamLeaderIds.includes(id),
      );

      employeeIds = [...teamLeaderIds, ...employeeSubordinates];
    } else {
      employeeIds = [userId];
    }

    if (!employeeIds.length) {
      return Helper.response(false, "No leave records found", [], res, 200);
    }

    /* =====================================================
        FETCH LEAVES
    ===================================================== */

    const andClauses = [];
    if (month) andClauses.push(where(fn("EXTRACT", literal('MONTH FROM "fromDate"')), month));
    if (year) andClauses.push(where(fn("EXTRACT", literal('YEAR FROM "fromDate"')), year));

    let leaveBranchWhere;
    if (branchAccessRole && directorScopedBranchIds) {
      leaveBranchWhere = { [Op.in]: directorScopedBranchIds };
    } else if (branchId == "All") {
      leaveBranchWhere = { [Op.ne]: null };
    } else {
      leaveBranchWhere = branchId;
    }

    const leaveApplications = await leave_application.findAll({
      where: {
        tenantId,
        branchId: leaveBranchWhere,
        employeeId: { [Op.in]: employeeIds },
        ...(andClauses.length > 0 && { [Op.and]: andClauses }),
      },
      order: [["appliedOn", "DESC"]],
      raw: true,
    });

    if (!leaveApplications.length) {
      return Helper.response(true, "No leave records found", [], res, 200);
    }

    /* =====================================================
        FETCH REQUIRED MASTER DATA (OPTIMIZED)
    ===================================================== */

    const allEmployeeIds = [
      ...new Set(leaveApplications.map((l) => l.employeeId)),
    ];

    const employees = await empPersonal.findAll({
      where: { id: { [Op.in]: allEmployeeIds }, tenantId },
      attributes: ["id", "firstName", "lastName", "branchId"],
      raw: true,
    });

    const branches = await branch.findAll({
      attributes: ["id", "name"],
      raw: true,
    });

    const leaveTypes = await leaveMaster.findAll({
      where: { tenantId },
      attributes: ["id", "leaveName", "leaveCode"],
      raw: true,
    });

    /* =====================================================
        MAP DATA
    ===================================================== */

    const leaveData = leaveApplications.map((item) => {
      const employee = employees.find((e) => e.id === item.employeeId);
      const branchData = branches.find((b) => b.id === employee?.branchId);
      const leaveType = leaveTypes.find((l) => l.id === item.leaveTypeId);

      return {
        ...item,
        employeeName:
          `${employee?.firstName ?? ""} ${employee?.lastName ?? ""}`.trim(),
        branchName: branchData?.name ?? null,
        leaveName: leaveType?.leaveName ?? null,
        leaveCode: leaveType?.leaveCode ?? null,
        leaveStatus: item.employeeId == userId ? "self" : "team",
      };
    });

    return Helper.response(
      true,
      "Leave List fetched successfully",
      leaveData,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching leave list:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

exports.getMyLeaveHistory = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const employeeId = req.users?.id;
  const branchId = req.users?.branchId;

  if (!tenantId || !branchId || branchId === "null") {
    return Helper.response(false, "Required fields missing", [], res, 400);
  }

  try {
    const { leaveTypeId, month, year } = req.body || {};

    const andClauses = [];
    if (year) andClauses.push(where(fn("EXTRACT", literal('YEAR FROM "fromDate"')), year));
    if (month) andClauses.push(where(fn("EXTRACT", literal('MONTH FROM "fromDate"')), month));

    const whereClause = {
      tenantId,
      employeeId,
      branchId,
      ...(leaveTypeId && { leaveTypeId }),
      ...(andClauses.length > 0 && { [Op.and]: andClauses }),
    };

    const leaves = await leave_application.findAll({
      where: whereClause,
      order: [["fromDate", "DESC"]],
      raw: true,
    });

    const leaveTypes = await leaveMaster.findAll({
      where: { tenantId },
      attributes: ["id", "leaveName", "leaveCode"],
      raw: true,
    });
    const ltMap = Object.fromEntries(leaveTypes.map((l) => [l.id, l]));

    const data = leaves.map((l) => ({
      ...l,
      leaveName: ltMap[l.leaveTypeId]?.leaveName ?? null,
      leaveCode: ltMap[l.leaveTypeId]?.leaveCode ?? null,
    }));

    return Helper.response(true, "Leave history fetched", data, res, 200);
  } catch (error) {
    console.error("Error fetching leave history:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

/** Pending leaves for the logged-in user and their team. Same path for every role. */
exports.getPendingLeaveList = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const userId = req.users?.id;
    const role = req.users?.role;
    const branchId = req.users?.branchId;
    const accessibleBranchIds = Helper.getAccessibleBranchIds(req.users);
    const branchAccessRole = Helper.isBranchAccessRole(req.users);

    if (!tenantId || !userId) {
      return Helper.response(false, "User Not Found", {}, res, 404);
    }
    if (!branchAccessRole && (!branchId || branchId === "null")) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (branchAccessRole && !accessibleBranchIds.length) {
      return Helper.response(false, "No branch access assigned", {}, res, 200);
    }

    let teamIds = [];
    let teamBranchWhere = branchId;
    let myBranchWhere = branchId;

    if (branchAccessRole) {
      const scoped = Helper.resolveBranchScope(
        req.body?.branchId || "All",
        accessibleBranchIds,
      );
      teamBranchWhere = { [Op.in]: scoped };
      myBranchWhere = { [Op.in]: scoped };
      const branchEmps = await empPersonal.findAll({
        where: {
          tenantId,
          branchId: teamBranchWhere,
          status: "active",
          id: { [Op.ne]: userId },
        },
        attributes: ["id"],
        raw: true,
      });
      teamIds = branchEmps.map((e) => e.id);
    } else {
      teamIds = [
        ...new Set(await Helper.getAllSubordinates(userId, branchId, tenantId)),
      ].filter((id) => id && id !== userId);
    }

    const [myLeaves, teamLeaves] = await Promise.all([
      leave_application.findAll({
        where: {
          tenantId,
          branchId: myBranchWhere,
          employeeId: userId,
          status: "pending",
        },
        order: [["appliedOn", "DESC"]],
        raw: true,
      }),
      teamIds.length
        ? leave_application.findAll({
            where: {
              tenantId,
              branchId: teamBranchWhere,
              employeeId: { [Op.in]: teamIds },
              status: "pending",
            },
            order: [["appliedOn", "DESC"]],
            raw: true,
          })
        : [],
    ]);

    const applications = [...myLeaves, ...teamLeaves];
    const employeeIds = [...new Set(applications.map((l) => l.employeeId))];

    const [employees, branches, leaveTypes] = await Promise.all([
      employeeIds.length
        ? empPersonal.findAll({
            where: { id: { [Op.in]: employeeIds }, tenantId },
            attributes: ["id", "firstName", "lastName", "empCode", "branchId"],
            raw: true,
          })
        : [],
      branch.findAll({ attributes: ["id", "name"], raw: true }),
      leaveMaster.findAll({
        where: { tenantId },
        attributes: ["id", "leaveName", "leaveCode"],
        raw: true,
      }),
    ]);

    const mapLeave = (item) => {
      const employee = employees.find((e) => e.id === item.employeeId);
      const branchData = branches.find((b) => b.id === employee?.branchId);
      const leaveType = leaveTypes.find((l) => l.id === item.leaveTypeId);
      return {
        ...item,
        empCode: employee?.empCode ?? null,
        employeeName:
          `${employee?.firstName ?? ""} ${employee?.lastName ?? ""}`.trim(),
        branchName: branchData?.name ?? null,
        leaveName: leaveType?.leaveName ?? null,
        leaveCode: leaveType?.leaveCode ?? null,
      };
    };

    return Helper.response(
      true,
      "Pending leave list fetched successfully",
      {
        myLeaveList: myLeaves.map(mapLeave),
        teamLeaveList: teamLeaves.map(mapLeave),
      },
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching pending leave list:", error);
    return Helper.response(false, error.message, {}, res, 500);
  }
};
// exports.getAppAppliedLeaves = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const userId = req.users?.id;
//   const role = req.users?.role; // e.g., 'employee', 'teamLeader', 'director'
//   console.log(tenantId);

//   if (!tenantId) {
//     return Helper.response(false, "User Not Found", [], res, 404);
//   }

//   let branchId = req.users && req.users.branchId;

//   if (!branchId || branchId == "null") {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }

//   try {
//     const date = new Date();

//     const currentMonth = date.getMonth() + 1;
//     const currentYear = date.getFullYear();

//     const { month = currentMonth, year = currentYear } = req.body || {};
//     let employeeIds = [];
//     let leaveApplications;
//     if (role == "teamLeader") {
//       const reportees = await empPersonal.findAll({
//         where: {
//           reportingPersonId: userId,
//           status: "active",
//           tenantId,
//           branchId,
//         },
//         attributes: ["id"],
//         raw: true,
//       });
//       employeeIds = reportees.map((e) => e.id);
//       employeeIds.push(userId);
//     } else if (role == "director") {
//       let directReportees;
//       if (branchId == "All") {
//         directReportees = await empPersonal.findAll({
//           where: {
//             // reportingPersonId: userId,
//             tenantId,
//             // branchId,
//             status: "active",
//           },
//           attributes: ["id"],
//           raw: true,
//         });
//       } else {
//         branchId = req.body.branchId ? req.body.branchId : branchId;
//         directReportees = await empPersonal.findAll({
//           where: {
//             // reportingPersonId: userId,
//             tenantId,
//             branchId,
//             status: "active",
//           },
//           attributes: ["id"],
//           raw: true,
//         });
//       }
//       //  directReportees = await empPersonal.findAll({
//       //   where: {
//       //     // reportingPersonId: userId,
//       //     tenantId,
//       //     branchId,
//       //     status: "active",
//       //   },
//       //   attributes: ["id"],
//       //   raw: true,
//       // });

//       var teamLeaderIds = directReportees.map((e) => e.id);

//       const subordinateIds = await Helper.getAllSubordinates(
//         userId,
//         branchId,
//         tenantId,
//       );

//       var employeeSubordinates = subordinateIds.filter(
//         (id) => !teamLeaderIds.includes(id),
//       );

//       employeeIds = [...teamLeaderIds, ...employeeSubordinates];
//     } else if (role === "manager") {

//       let directReportees;
//       if (branchId == "All") {
//         directReportees = await empPersonal.findAll({
//           where: {
//             reportingPersonId: userId,
//             tenantId,
//             // branchId,
//             status: "active",
//           },
//           attributes: ["id"],
//           raw: true,
//         });
//       } else {
//         branchId = req.body.branchId ? req.body.branchId : branchId;
//         directReportees = await empPersonal.findAll({
//           where: {
//             reportingPersonId: userId,
//             tenantId,
//             branchId,
//             status: "active",
//           },
//           attributes: ["id"],
//           raw: true,
//         });
//       }

//       // const directReportees = await empPersonal.findAll({
//       //   where: {
//       //     reportingPersonId: userId,
//       //     tenantId,
//       //     branchId,
//       //     status: "active",
//       //   },
//       //   attributes: ["id"],
//       //   raw: true,
//       // });

//       var teamLeaderIds = directReportees.map((e) => e.id);

//       const subordinateIds = await Helper.getAllSubordinates(
//         userId,
//         branchId,
//         tenantId,
//       );

//       var employeeSubordinates = subordinateIds.filter(
//         (id) => !teamLeaderIds.includes(id),
//       );

//       employeeIds = [...teamLeaderIds, ...employeeSubordinates];
//     } else {
//       employeeIds = [userId];
//     }

//     if (employeeIds.length == 0) {
//       return Helper.response(false, "No leave records found", [], res, 200);
//     }

//     // Fetch leave applications
//     if (role == "manager") {
//       const teamleaderLeave = await leave_application.findAll({
//         where: {
//           tenantId,
//           branchId,
//           employeeId: { [Op.in]: teamLeaderIds },
//           [Op.and]: [
//             where(fn("EXTRACT", literal('MONTH FROM "fromDate"')), month),
//             where(fn("EXTRACT", literal('YEAR FROM "fromDate"')), year),
//           ],
//         },
//         raw: true,
//         order: [["appliedOn", "desc"]],
//       });
//       const employeeSubordinator = await leave_application.findAll({
//         where: {
//           tenantId,
//           branchId,
//           employeeId: { [Op.in]: employeeSubordinates },
//           [Op.and]: [
//             where(fn("EXTRACT", literal('MONTH FROM "fromDate"')), month),
//             where(fn("EXTRACT", literal('YEAR FROM "fromDate"')), year),
//           ],
//           status: {
//             [Op.ne]: "pending",
//           },
//         },
//         raw: true,
//         order: [["appliedOn", "desc"]],
//       });

//       leaveApplications = [...teamleaderLeave, ...employeeSubordinator];
//     } else {
//       leaveApplications = await leave_application.findAll({
//         where: {
//           tenantId,
//           branchId,
//           employeeId: { [Op.in]: employeeIds },
//           [Op.and]: [
//             where(fn("EXTRACT", literal('MONTH FROM "fromDate"')), month),
//             where(fn("EXTRACT", literal('YEAR FROM "fromDate"')), year),
//           ],
//         },
//         order: [["appliedOn", "desc"]],
//         raw: true,
//       });
//     }

//     const leaveData = await Promise.all(
//       leaveApplications.map(async (item) => {
//         const employee = await empPersonal.findOne({
//           where: { id: item.employeeId, tenantId, branchId },
//           attributes: ["firstName", "lastName"],
//         });
//         const branchName = await branch.findOne({
//           where: { id: employee?.branchId },
//           raw:true,
//           attributes: ["name"],
//         });

//         const leaveType = await leaveMaster.findOne({
//           where: { id: item.leaveTypeId, tenantId, branchId },
//           attributes: ["leaveName", "leaveCode"],
//         });

//         let approvedBy = null;
//         let recommendBy = null;
//         let CanceledBy = null;
//         if (item.approverId) {
//           const approver = await empPersonal.findOne({
//             where: { id: item.approverId, tenantId, branchId },
//             attributes: ["firstName", "lastName"],
//           });
//           approvedBy = `${approver?.firstName ?? ""} ${
//             approver?.lastName ?? ""
//           }`.trim();
//         }
//         if (item.recommendedId) {
//           const approver = await empPersonal.findOne({
//             where: { id: item.recommendedId, tenantId, branchId },
//             attributes: ["firstName", "lastName"],
//           });
//           recommendBy = `${approver?.firstName ?? ""} ${
//             approver?.lastName ?? ""
//           }`.trim();
//         }
//         if (item.canceledId) {
//           const approver = await empPersonal.findOne({
//             where: { id: item.canceledId, tenantId, branchId },
//             attributes: ["firstName", "lastName"],
//           });
//           CanceledBy = `${approver?.firstName ?? ""} ${
//             approver?.lastName ?? ""
//           }`.trim();
//         }
//         let leavestaus;
//         if (item.employeeId == userId) {
//           leavestaus = "self";
//         } else {
//           leavestaus = "team";
//         }
//         return {
//           ...item,
//           employeeName: `${employee?.firstName ?? ""} ${
//             employee?.lastName ?? ""
//           }`.trim(),
//           leaveName: leaveType?.leaveName ?? null,
//           leaveCode: leaveType?.leaveCode ?? null,
//           approvedBy,
//           branchName:branchName?.name??null,
//           leavestaus: leavestaus,
//           recommendBy: recommendBy ?? null,
//           CanceledBy: CanceledBy ?? null,
//         };
//       }),
//     );

//     return Helper.response(
//       true,
//       "Leave List fetched successfully",
//       leaveData,
//       res,
//       200,
//     );
//   } catch (error) {
//     console.error("Error fetching leave list:", error);
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

exports.applyRegularization = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { attendanceDate, inTimeRequested, outTimeRequested, reason } = req.body;

    const employeeId = req.users?.id;
    const tenantId = req.users?.tenantId;
    const createdBy = req.users?.id;
    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if(!inTimeRequested && !outTimeRequested){
      return Helper.response(
        false,
        "Either inTimeRequested or outTimeRequested must be provided",
        {},
        res,
        400,
      );
    }

    if (!employeeId || !attendanceDate || !reason || !tenantId) {
      return Helper.response(
        false,
        "employeeId, attendanceDate, reason & tenantId are required",
        {},
        res,
        400,
      );
    }

    // const today = new Date();
    // const attDate = new Date(attendanceDate);

    // today.setHours(0, 0, 0, 0);
    // attDate.setHours(0, 0, 0, 0);

    // const diffTime = today.getTime() - attDate.getTime();
    // const diffDays = diffTime / (1000 * 60 * 60 * 24);

    // if (diffDays > 2) {
    //   await t.rollback();
    //   return Helper.response(
    //     false,
    //     "Regularization allowed only within 2 days from attendance date",
    //     {},
    //     res,
    //     200,
    //   );
    // }


    const today = new Date();
    const attDate = new Date(attendanceDate);

    today.setHours(0, 0, 0, 0);
    attDate.setHours(0, 0, 0, 0);

    if (attDate > today) {
      await t.rollback();
      return Helper.response(false, "Attendance date cannot be in the future", {}, res, 200);
    }

    // Count weekdays after attendance date up to today (Sat/Sun skipped)
    const countWorkingDaysBetween = (from, to) => {
      let count = 0;
      const d = new Date(from);
      d.setDate(d.getDate() + 1); // start from next day
      while (d <= to) {
        const day = d.getDay(); // 0 = Sun, 6 = Sat
        if (day !== 0 && day !== 6) count++;
        d.setDate(d.getDate() + 1);
      }
      return count;
    };

    const workingDiff = countWorkingDaysBetween(attDate, today);

    if (workingDiff > 2) {
      await t.rollback();
      return Helper.response(
        false,
        "Regularization allowed only within 2 working days from attendance date (weekends excluded)",
        {},
        res,
        200,
      );
    }

    const payload = {
      employeeId,
      attendanceDate,
      inTimeRequested,
      outTimeRequested,
      reason,
      tenantId,
      branchId,
      createdBy,
      status: "pending",
    };

    const existing = await AttendanceRegularization.findOne({
      where: {
        employeeId,
        tenantId,
        attendanceDate,
        branchId,
      },
      transaction: t,
    });

    let request;
    const oldRequest = toPlain(existing);

    if (!existing) {
      request = await AttendanceRegularization.create(payload, {
        transaction: t,
      });
    } else {
      await AttendanceRegularization.update(payload, {
        where: { id: existing.id },
        transaction: t,
      });

      request = await AttendanceRegularization.findByPk(existing.id, {
        transaction: t,
      });
    }

    await t.commit();

    await writeAudit({
      req,
      actionType: existing ? "REGULARIZATION_UPDATE" : "REGULARIZATION_CREATE",
      referenceId: request.id,
      employeeId,
      oldValue: oldRequest,
      newValue: request,
      remarks: `Regularization ${existing ? "updated" : "created"} for ${attendanceDate}`,
    });

    return Helper.response(
      true,
      "Regularization request submitted",
      request,
      res,
      200,
    );
  } catch (err) {
    await t.rollback();
    return Helper.response(false, err.message, {}, res, 500);
  }
};

exports.getMyRegularizations = async (req, res) => {
  try {
    const employeeId = req.users.id;
    const tenantId = req.users.tenantId;
    const date = new Date();

    const currentMonth = date.getMonth() + 1;
    const currentYear = date.getFullYear();

    const { month = currentMonth, year = currentYear } = req.body || {};
    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    const list = await AttendanceRegularization.findAll({
      where: {
        employeeId,
        tenantId,
        branchId,
        [Op.and]: [
          where(fn("EXTRACT", literal('MONTH FROM "attendanceDate"')), month),
          where(fn("EXTRACT", literal('YEAR FROM "attendanceDate"')), year),
        ],
      },
      order: [["createdAt", "DESC"]],
      raw: true,
    });
    if (list.length == 0) {
      return Helper.response(false, "No Data Found", [], res, 200);
    }

    const finalData = await Promise.all(
      list.map(async (item) => {
        const empData = await empPersonal.findOne({
          where: {
            id: item?.employeeId,
            branchId,
          },
        });
        return {
          ...item,
          name: empData ? `${empData?.firstName} ${empData?.lastName}` : null,
          empCode: empData ? `${empData?.empCode}` : null,
          email: empData ? `${empData?.email}` : null,
        };
      }),
    );

    return Helper.response(
      true,
      "Data Found Successfully",
      finalData,
      res,
      200,
    );
  } catch (err) {
    console.log("error:", err);

    return Helper.response(false, err?.message, {}, res, 500);
  }
};

/**
 * GET attendance + regularization for one date (for apply-regularization prefills).
 * Body: { date: "YYYY-MM-DD", employeeId?: uuid } — employeeId defaults to logged-in user.
 * - If attendance exists → checkIn / checkOut filled from attendance
 * - If no attendance → checkIn / checkOut = null
 * - If regularization exists for that date → included in response
 */
exports.getAttendanceByDateForRegularization = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const branchId = req.users && req.users.branchId;
    const employeeId = req.users?.id;
    const { date } = req.body || {};

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId || !employeeId) {
      return Helper.response(false, "User Not Found", [], res, 404);
    }
    if (!date) {
      return Helper.response(false, "date is required (YYYY-MM-DD)", {}, res, 200);
    }

    const attendanceDate = moment(date, "YYYY-MM-DD", true);
    if (!attendanceDate.isValid()) {
      return Helper.response(false, "Invalid date format. Use YYYY-MM-DD", {}, res, 200);
    }
    const dateStr = attendanceDate.format("YYYY-MM-DD");

    const extractTime = (raw) => {
      if (raw == null || raw === "" || raw === 0) return null;
      const s = String(raw).trim();
      if (!s) return null;
      // "YYYY-MM-DD HH:mm:ss" or "HH:mm:ss" / "HH:mm"
      if (s.includes(" ")) {
        const part = s.split(" ")[1] || "";
        return part.slice(0, 5) || null;
      }
      return s.length >= 5 ? s.slice(0, 5) : s;
    };

    const [attRow, regularization] = await Promise.all([
      attendance.findOne({
        where: {
          employeeId,
          tenantId,
          branchId,
          date: dateStr,
        },
        raw: true,
      }),
      AttendanceRegularization.findOne({
        where: {
          employeeId,
          tenantId,
          branchId,
          attendanceDate: dateStr,
        },
        order: [["createdAt", "DESC"]],
        raw: true,
      }),
    ]);

    // Prefer attendance times; fill gaps from regularization requested times
    let checkIn = attRow ? extractTime(attRow.check_in_time) : null;
    let checkOut = attRow ? extractTime(attRow.check_out_time) : null;
    if (!checkIn && regularization) {
      checkIn = extractTime(regularization.inTimeRequested);
    }
    if (!checkOut && regularization) {
      checkOut = extractTime(regularization.outTimeRequested);
    }

    return Helper.response(
      true,
      "Success",
      { date: dateStr, checkIn, checkOut, reason: regularization?.reason },
      res,
      200,
    );
  } catch (err) {
    console.error("getAttendanceByDateForRegularization:", err);
    return Helper.response(false, err?.message || "Server error", {}, res, 500);
  }
};

/**
 * Monthly attendance for one employee with day-wise status.
 * Body: { employeeId, month, year }
 * Status: Present / Late / Absent / On Leave / First Half / Second Half /
 *         Holiday / Week Off / Regularized / Half Day
 */
exports.getEmployeeMonthlyAttendance = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const { employeeId, month, year } = req.body || {};

    if (!tenantId) {
      return Helper.response(false, "User Not Found", [], res, 404);
    }
    if (!employeeId) {
      return Helper.response(false, "employeeId is required", {}, res, 200);
    }
    if (!month || !year) {
      return Helper.response(false, "month and year are required", {}, res, 200);
    }

    const monthNum = Number(month);
    const yearNum = Number(year);
    if (
      !Number.isInteger(monthNum) ||
      monthNum < 1 ||
      monthNum > 12 ||
      !Number.isInteger(yearNum)
    ) {
      return Helper.response(false, "Invalid month or year", {}, res, 200);
    }

    const emp = await empPersonal.findOne({
      where: { id: employeeId, tenantId, status: "active" },
      attributes: [
        "id",
        "firstName",
        "lastName",
        "empCode",
        "branchId",
        "shift_id",
        "week_off_days",
      ],
      raw: true,
    });
    if (!emp) {
      return Helper.response(false, "Employee not found", {}, res, 404);
    }

    const branchId = emp.branchId;
    if (!branchId || branchId == "null") {
      return Helper.response(false, "Employee branchId is missing", {}, res, 200);
    }

    const startDate = moment(
      `${yearNum}-${String(monthNum).padStart(2, "0")}-01`,
      "YYYY-MM-DD",
    );
    const endDate = startDate.clone().endOf("month");
    const today = moment();
    let loopEndDate = endDate;
    if (startDate.isSame(today, "month") && startDate.isSame(today, "year")) {
      loopEndDate = today.clone();
    }
    const fromStr = startDate.format("YYYY-MM-DD");
    const toStr = endDate.format("YYYY-MM-DD");
    const totalDays = loopEndDate.date();

    const extractTime = (raw) => {
      if (raw == null || raw === "" || raw === 0) return null;
      const s = String(raw).trim();
      if (!s) return null;
      if (s.includes(" ")) {
        const part = s.split(" ")[1] || "";
        return part.slice(0, 5) || null;
      }
      return s.length >= 5 ? s.slice(0, 5) : s;
    };

    const [
      shiftMapRaw,
      AttendanceSettings,
      records,
      rhTypes,
      holidaysInRange,
      leavesInRange,
      regsInRange,
    ] = await Promise.all([
      Shift.findAll({
        where: {
          tenantId,
          branchId,
          shift: emp.shift_id,
          status: { [Op.in]: ["active", "inactive"] },
        },
        attributes: ["day_of_week", "is_week_off", "startTime", "endTime", "status"],
        raw: true,
      }),
      attendanceSetting.findOne({ where: { tenantId, branchId }, raw: true }),
      attendance.findAll({
        where: {
          employeeId,
          tenantId,
          branchId,
          date: { [Op.between]: [fromStr, toStr] },
        },
        attributes: ["date", "check_in_time", "check_out_time", "is_present"],
        raw: true,
      }),
      HolidayType.findAll({
        where: {
          tenantId,
          branchId,
          status: "active",
          name: { [Op.iLike]: "%restricted%" },
        },
        attributes: ["id"],
        raw: true,
      }),
      holiday.findAll({
        where: {
          tenantId,
          branchId,
          status: "active",
          date: { [Op.between]: [fromStr, toStr] },
        },
        raw: true,
      }),
      leave_application.findAll({
        where: {
          employeeId,
          tenantId,
          branchId,
          fromDate: { [Op.lte]: toStr },
          toDate: { [Op.gte]: fromStr },
          status: { [Op.notIn]: ["rejected", "self_declined"] },
        },
        raw: true,
      }),
      AttendanceRegularization.findAll({
        where: {
          employeeId,
          tenantId,
          branchId,
          attendanceDate: { [Op.between]: [fromStr, toStr] },
        },
        order: [["createdAt", "DESC"]],
        raw: true,
      }),
    ]);

    const shiftMap = (shiftMapRaw || []).map((s) => ({
      ...s,
      day_num:
        typeof s.day_of_week == "string"
          ? dayMap[s.day_of_week]
          : s.day_of_week,
    }));
    const weekOffDays = shiftMap
      .filter((s) => s.is_week_off)
      .map((s) => s.day_num);

    // Employee-wise week off (fixed days + roster). No override => old logic.
    const weekOffRosterMap = await WeekOff.loadRosterMap({
      tenantId,
      employeeIds: [emp.id],
      from: fromStr,
      to: toStr,
    });
    const getEmpShiftForDate = (dateStr, dayNum) =>
      WeekOff.effectiveShiftRow({
        emp,
        date: dateStr,
        shiftRow: shiftMap.find((s) => s.day_num == dayNum),
        shiftRows: shiftMap,
        rosterMap: weekOffRosterMap,
      });
    const isEmpWeekOffDate = (dateStr, dayNum) =>
      WeekOff.hasOverride({ emp, date: dateStr, rosterMap: weekOffRosterMap })
        ? !!getEmpShiftForDate(dateStr, dayNum)?.is_week_off
        : weekOffDays.includes(dayNum);

    const rhTypeIds = new Set((rhTypes || []).map((t) => String(t.id)));
    const holidayMap = new Map();
    for (const h of holidaysInRange || []) {
      if (rhTypeIds.size && rhTypeIds.has(String(h.holiday_type))) continue;
      holidayMap.set(moment(h.date).format("YYYY-MM-DD"), h);
    }

    const attMap = new Map();
    for (const r of records || []) {
      const d = moment(r.date).format("YYYY-MM-DD");
      attMap.set(d, r);
    }

    const leaveForDate = (dateStr) =>
      (leavesInRange || []).find(
        (l) =>
          moment(l.fromDate).format("YYYY-MM-DD") <= dateStr &&
          moment(l.toDate).format("YYYY-MM-DD") >= dateStr,
      );

    const regMap = new Map();
    for (const r of regsInRange || []) {
      const d = moment(r.attendanceDate).format("YYYY-MM-DD");
      if (!regMap.has(d)) regMap.set(d, r); // latest first due to order
    }

    const resolveLeaveStatus = (leaveData, dateStr) => {
      if (!leaveData) return null;
      const from = moment(leaveData.fromDate).format("YYYY-MM-DD");
      const to = moment(leaveData.toDate).format("YYYY-MM-DD");
      if (from == dateStr && to == dateStr) {
        if (leaveData.duration_type == "first_half") return "First Half";
        if (leaveData.duration_type == "second_half") return "Second Half";
        return "On Leave";
      }
      if (from == dateStr) {
        return leaveData.duration_type == "second_half"
          ? "Second Half"
          : "On Leave";
      }
      if (to == dateStr) {
        return leaveData.to_duration_type == "first_half"
          ? "First Half"
          : "On Leave";
      }
      return "On Leave";
    };

    const data = [];
    for (let i = 1; i <= totalDays; i++) {
      const currentDate = moment(
        `${yearNum}-${String(monthNum).padStart(2, "0")}-${String(i).padStart(2, "0")}`,
        "YYYY-MM-DD",
      );
      const dateStr = currentDate.format("YYYY-MM-DD");
      const dayNum = currentDate.day();
      const dayName = currentDate.format("dddd");
      const entry = attMap.get(dateStr);
      const HolidayData = holidayMap.get(dateStr);
      const leaveData = leaveForDate(dateStr);
      const reg = regMap.get(dateStr) || null;
      const regStatus = reg?.status ? String(reg.status).toLowerCase() : null;
      const isRegularized = !!reg;
      const isApprovedReg = regStatus === "approved";

      let status = "Absent";
      let checkIn = entry ? extractTime(entry.check_in_time) : null;
      let checkOut = entry ? extractTime(entry.check_out_time) : null;

      if (isApprovedReg) {
        // Approved regularization — prefer attendance times, else requested
        if (!checkIn) checkIn = extractTime(reg.inTimeRequested);
        if (!checkOut) checkOut = extractTime(reg.outTimeRequested);
        status = "Regularized";
      } else if (!entry) {
        if (HolidayData) {
          status = "Holiday";
        } else {
          const leaveStatus = resolveLeaveStatus(leaveData, dateStr);
          if (leaveStatus) {
            status = leaveStatus;
          } else if (isEmpWeekOffDate(dateStr, dayNum)) {
            status = "Week Off";
          } else {
            status = "Absent";
          }
        }
      } else {
        const leaveStatus = resolveLeaveStatus(leaveData, dateStr);
        const shiftForDay = getEmpShiftForDate(dateStr, dayNum);
        if (leaveStatus && (leaveStatus === "First Half" || leaveStatus === "Second Half")) {
          status = leaveStatus;
        } else if (shiftForDay && checkIn) {
          const shiftStart = (
            clockOnDate(dateStr, shiftForDay.startTime) ||
            moment(`${dateStr} ${shiftForDay.startTime}`, "YYYY-MM-DD HH:mm:ss")
          )
            .clone()
            .seconds(0)
            .milliseconds(0);
          let shiftEnd = (
            clockOnDate(dateStr, shiftForDay.endTime) ||
            moment(`${dateStr} ${shiftForDay.endTime}`, "YYYY-MM-DD HH:mm:ss")
          )
            .clone()
            .seconds(0)
            .milliseconds(0);
          if (shiftEnd.isBefore(shiftStart) || shiftEnd.isSame(shiftStart)) {
            shiftEnd.add(1, "day");
          }

          const checkInTime = moment(`${dateStr} ${checkIn}`, "YYYY-MM-DD HH:mm")
            .seconds(0)
            .milliseconds(0);
          const allowedTime = shiftStart
            .clone()
            .add(AttendanceSettings?.graceMinutes || 0, "minutes");

          if (checkInTime.isAfter(allowedTime)) {
            const minutesLate = checkInTime.diff(allowedTime, "minutes");
            if (minutesLate >= 60) {
              const hours = Math.floor(minutesLate / 60);
              const mins = minutesLate % 60;
              status =
                mins === 0
                  ? `Late by ${hours} hr${hours > 1 ? "s" : ""}`
                  : `Late by ${hours} hr${hours > 1 ? "s" : ""} ${mins} min`;
            } else {
              status = `Late by ${minutesLate} min`;
            }
          } else if (checkOut) {
            let checkOutTime = moment(
              `${dateStr} ${checkOut}`,
              "YYYY-MM-DD HH:mm",
            )
              .seconds(0)
              .milliseconds(0);
            checkOutTime = alignOvernightCheckout(
              checkInTime,
              checkOutTime,
              shiftStart,
              shiftEnd,
            );
            status = checkOutTime.isBefore(shiftEnd) ? "Half Day" : "Present";
          } else {
            status = "Present";
          }
        } else if (checkIn) {
          status = "Present";
        } else {
          status = "Absent";
        }
      }

      data.push({
        date: dateStr,
        day: dayName,
        checkIn,
        checkOut,
        status,
        isRegularized,
        regularizationStatus: regStatus,
        holidayName: HolidayData?.holiday_name ?? null,
      });
    }

    return Helper.response(
      true,
      "Monthly attendance found",
      {
        employeeId: emp.id,
        empCode: emp.empCode ?? null,
        employee_name: `${emp.firstName || ""} ${emp.lastName || ""}`.trim(),
        branchId,
        month: monthNum,
        year: yearNum,
        attendance: data,
      },
      res,
      200,
    );
  } catch (err) {
    console.error("getEmployeeMonthlyAttendance:", err);
    return Helper.response(false, err?.message || "Server error", {}, res, 500);
  }
};

exports.getPendingApproverRequests = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const approverId = req.users?.id;

    const { startDate, endDate, emp_id, status = "pending" } = req.body;

    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    // status can be one value ("pending") or a list (["pending", "approved"]).
    const whereCondition = {
      status: Array.isArray(status) ? { [Op.in]: status.filter(Boolean) } : status,
    };

    if (emp_id && emp_id !== "All") {
      whereCondition.employeeId = emp_id;
    }

    if (startDate && endDate) {
      whereCondition.attendanceDate = {
        [Op.between]: [startDate, endDate],
      };
    }

    if (tenantId) {
      whereCondition.tenantId = tenantId;
    }
    if (branchId) {
      whereCondition.branchId = branchId;
    }

    const list = await AttendanceRegularization.findAll({
      where: whereCondition,
      raw: true,
      order: [["createdAt", "DESC"]],
    });

    if (!Array.isArray(list) || list.length === 0) {
      return Helper.response(false, "No Data Found", [], res, 200);
    }

    // Enrich with employee details (N+1 query — consider using include)
    const finalData = await Promise.all(
      list.map(async (item) => {
        const empData = await empPersonal.findOne({
          where: { id: item?.employeeId, status: "active" },
          raw: true,
        });

        return {
          ...item,
          name: empData
            ? `${empData.firstName ?? ""} ${empData.lastName ?? ""}`.trim()
            : null,
          empCode: empData ? (empData.empCode ?? null) : null,
          email: empData ? (empData.email ?? null) : null,
        };
      }),
    );

    return Helper.response(
      true,
      "Data Found Successfully",
      finalData,
      res,
      200,
    );
  } catch (err) {
    console.error("getPendingApproverRequests error:", err);
    return Helper.response(
      false,
      err?.message || "Internal Server Error",
      {},
      res,
      500,
    );
  }
};

exports.updateRegularizationStatus = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    let { ids, status } = req.body;
    const approverId = req.users?.id;

    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!ids) {
      ids = req.body.id;
    }

    if (!ids || !status) {
      return Helper.response(
        false,
        "id and valid status (approved/rejected) are required",
        {},
        res,
        400,
      );
    }

    // Convert single ID into array
    const ids1 = Array.isArray(ids) ? ids : [ids];

    // Fetch all requests
    const requests = await AttendanceRegularization.findAll({
      where: { id: { [Op.in]: ids1 }, branchId },
      transaction: t,
    });

    if (requests.length == 0) {
      return Helper.response(false, "No matching requests found", {}, res, 404);
    }

    const auditEntries = [];

    // Process each request
    for (const request of requests) {
      const oldRequest = toPlain(request);

      request.status = status;
      request.approverId = approverId;
      request.approvedAt = new Date();

      // Only process attendance if approved
      if (status == "approved") {
        const attendanceDate = request.attendanceDate;
        const dateObj = new Date(attendanceDate);

        const month = dateObj.getMonth() + 1;
        const year = dateObj.getFullYear();

        const formatDateTime = (rawTime, baseDate) => {
          if (!rawTime) return null;

          let timePart = rawTime.includes(" ")
            ? rawTime.split(" ")[1]
            : rawTime;

          if (timePart.length == 5) timePart += ":00";

          return `${baseDate} ${timePart}`;
        };

        const checkIn = formatDateTime(request.inTimeRequested, attendanceDate);
        let checkOut = formatDateTime(
          request.outTimeRequested,
          attendanceDate,
        );

        const existingAttendance = await attendance.findOne({
          where: {
            employeeId: request.employeeId,
            date: attendanceDate,
            tenantId: request.tenantId,
            branchId,
          },
          transaction: t,
        });

        if (existingAttendance) {
          // Store originals so they can be restored if this approval is reverted
          request.originalCheckIn = existingAttendance.check_in_time;
          request.originalCheckOut = existingAttendance.check_out_time;
          request.wasNewAttendance = false;

          const prevIn = existingAttendance.check_in_time;
          const isWoMarker = prevIn === "WEEK_OFF" || prevIn === "WO";
          // Never keep Week Off marker when regularization supplies real punch times
          const nextCheckIn = checkIn || (isWoMarker ? null : prevIn);
          let nextCheckOut =
            checkOut ||
            (isWoMarker ? null : existingAttendance.check_out_time);

          if (checkOut) {
            nextCheckOut = await alignShiftCheckout({
              employeeId: request.employeeId,
              tenantId: request.tenantId,
              branchId,
              date: attendanceDate,
              checkIn: nextCheckIn,
              checkOut: nextCheckOut,
            });
          }

          await attendance.update(
            {
              check_in_time: nextCheckIn,
              check_out_time: nextCheckOut,
              is_present: !!(nextCheckIn && nextCheckOut && nextCheckIn !== "WEEK_OFF" && nextCheckIn !== "WO"),
              updatedBy: approverId,
            },
            {
              where: {
                employeeId: request.employeeId,
                date: attendanceDate,
                tenantId: request.tenantId,
                branchId,
              },
              transaction: t,
            },
          );
        } else {
          // No prior attendance record — we are creating one fresh
          request.originalCheckIn = null;
          request.originalCheckOut = null;
          request.wasNewAttendance = true;

          checkOut = await alignShiftCheckout({
            employeeId: request.employeeId,
            tenantId: request.tenantId,
            branchId,
            date: attendanceDate,
            checkIn,
            checkOut,
          });

          await attendance.create(
            {
              id: uuidv4(),
              tenantId: request.tenantId,
              employeeId: request.employeeId,
              ip_address: "REGULARIZATION",
              date: attendanceDate,
              month,
              year,
              check_in_time: checkIn,
              check_out_time: checkOut,
              is_present: true,
              createdBy: approverId,
              branchId,
            },
            { transaction: t },
          );
        }
      }

      await request.save({ transaction: t });

      auditEntries.push({ oldRequest, request });
    }

    await t.commit();

    for (const { oldRequest, request } of auditEntries) {
      await writeAudit({
        req,
        actionType: "REGULARIZATION_STATUS_UPDATE",
        referenceId: request.id,
        employeeId: request.employeeId,
        oldValue: oldRequest,
        newValue: request,
        remarks: `Regularization ${status} for ${request.attendanceDate}`,
      });
    }

    return Helper.response(true, "Updated successfully", {}, res, 200);
  } catch (err) {
    await t.rollback();
    console.error(err);
    return Helper.response(false, err.message, {}, res, 500);
  }
};

/** Distance in metres between two lat/lng points (haversine). */
const distanceMetres = (lat1, lng1, lat2, lng2) => {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(a));
};

/**
 * Branch range check for self check-in / check-out. Returns an error message, or null
 * when allowed. Only applies when the branch has a range and coordinates; employees
 * with live location tracking (field staff, isLocation) are not restricted.
 */
/** Keep values within DB varchar(50) columns (attendance imgs / lat / long / ip). */
const clipVarchar50 = (value) => {
  if (value == null || value === "") return null;
  const s = String(value);
  if (s.length <= 50) return s;
  const ext = path.extname(s);
  if (ext && ext.length < 50 && s.includes(".")) {
    return s.slice(0, 50 - ext.length) + ext;
  }
  return s.slice(0, 50);
};

const attendanceClientIp = (req) => {
  const ip = Helper.getIpAddress?.(req) ||
    req.headers["x-forwarded-for"]?.toString().split(",")[0]?.trim() ||
    req.socket?.remoteAddress ||
    "0.0.0.0";
  return clipVarchar50(ip) || "0.0.0.0";
};

const attendanceUploadName = (req) => clipVarchar50(req.files?.[0]?.filename || null);

const branchRangeError = async (tenantId, branchId, emp, latitude, longitude) => {
  if (!branchId || emp?.isLocation) return null;
  const b = await branch.findOne({
    where: { id: branchId, tenantId },
    attributes: ["name", "latitude", "longitude", "range"],
    raw: true,
  });
  const range = Number(b?.range);
  const bLat = Number(b?.latitude);
  const bLng = Number(b?.longitude);
  if (!b || !(range > 0) || b.latitude == null || b.longitude == null || !Number.isFinite(bLat) || !Number.isFinite(bLng)) {
    return null;
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (latitude == null || longitude == null || String(latitude).trim() === "" || String(longitude).trim() === "" ||
      !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return "Your location is required to mark attendance. Please turn on location and try again.";
  }
  const away = Math.round(distanceMetres(lat, lng, bLat, bLng));
  if (away <= range) return null;
  return `You are ${away} m away from ${b.name} branch. Attendance is allowed within ${range} m.`;
};

exports.markattendance = async (req, res) => {
  try {
    const { tenantId, id: employeeId } = req.users;
    const branchId = req.users?.branchId || null;

    if (!tenantId || !employeeId) {
      return Helper.response(false, "User not found", {}, res, 404);
    }

    const emp = await empPersonal.findOne({
      where: { id: employeeId, tenantId, status: "active" },
      attributes: ["id", "isofflineAtt", "isofflineAllTimeAtt", "shift_id", "branchId", "isLocation"],
      raw: true,
    });
    
    if (!emp) {
      return Helper.response(false, "Employee not found", {}, res, 404);
    }
    
    // Web / offline attendance must be enabled
    if (!emp.isofflineAtt) {
      return Helper.response(
        false,
        "Web attendance is not enabled for your account. Contact HR.",
        {},
        res,
        403,
      );
    }
    
    // Optional: if NOT all-time, you can later add shift-window check here
    // if (!emp.isofflineAllTimeAtt) { ... shift start/end validation ... }

    // Overnight shift still open: write check-out on yesterday's row until
    // 30 minutes after shift end. Every other punch keeps the path below.
    const overnightOpen = await openOvernightAttendance({
      tenantId,
      branchId: branchId || emp.branchId,
      employeeId,
      shiftName: emp.shift_id,
      now: moment(),
    });
    if (overnightOpen) {
      const openRecord = await attendance.findOne({
        where: { id: overnightOpen.id, tenantId, employeeId },
      });
      if (openRecord && !isRealPunch(openRecord.check_out_time)) {
        const rangeOnOpen = await branchRangeError(
          tenantId,
          openRecord.branchId || branchId || emp.branchId,
          emp,
          req.body?.latitude,
          req.body?.longitude,
        );
        if (rangeOnOpen) {
          return Helper.response(false, rangeOnOpen, {}, res, 403);
        }
        const nowLocal = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        const datetime = `${nowLocal.getFullYear()}-${pad(nowLocal.getMonth() + 1)}-${pad(nowLocal.getDate())} ${pad(nowLocal.getHours())}:${pad(nowLocal.getMinutes())}:${pad(nowLocal.getSeconds())}`;
        openRecord.check_out_time = datetime;
        openRecord.check_out_img = attendanceUploadName(req);
        openRecord.updatedBy = employeeId;
        openRecord.Outlatitude = clipVarchar50(req.body?.latitude);
        openRecord.Outlongitude = clipVarchar50(req.body?.longitude);
        await openRecord.save();
        return Helper.response(true, "Check-out successful", openRecord, res, 200);
      }
    }

    const today = new Date();
    const date = today.toISOString().split("T")[0];
    const month = today.getMonth() + 1;
    const year = today.getFullYear();

    // Format: YYYY-MM-DD HH:mm:ss  e.g. 2026-06-01 09:30:50
    const pad = (n) => String(n).padStart(2, "0");
    const datetime = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())} ${pad(today.getHours())}:${pad(today.getMinutes())}:${pad(today.getSeconds())}`;

    const ip_address = attendanceClientIp(req);
    const uploadName = attendanceUploadName(req);

    // Find today's attendance
    let attendanceRecord = await attendance.findOne({
      where: { tenantId, employeeId, date },
    });

    // Branch range: check against the branch this attendance belongs to
    const rangeError = await branchRangeError(
      tenantId,
      attendanceRecord?.branchId || branchId || emp.branchId,
      emp,
      req.body?.latitude,
      req.body?.longitude,
    );
    if (rangeError) {
      return Helper.response(false, rangeError, {}, res, 403);
    }

    if (!attendanceRecord) {
      attendanceRecord = await attendance.create({
        tenantId,
        employeeId,
        branchId,
        date,
        month,
        year,
        ip_address,
        Inlatitude: clipVarchar50(req.body.latitude),
        Inlongitude: clipVarchar50(req.body.longitude),
        check_in_time: datetime,
        is_present: true,
        createdBy: employeeId,
        check_in_img: uploadName,
      });

      return Helper.response(
        true,
        "Check-in successful",
        attendanceRecord,
        res,
        200,
      );
    }

    // if (attendanceRecord.check_out_time) {
    //   return Helper.response(
    //     false,
    //     "Attendance already marked for today",
    //     attendanceRecord,
    //     res,
    //     400
    //   );
    // }

    attendanceRecord.check_out_time = datetime;
    attendanceRecord.check_out_img = uploadName;
    attendanceRecord.updatedBy = employeeId;
    attendanceRecord.Outlatitude = clipVarchar50(req.body.latitude);
    attendanceRecord.Outlongitude = clipVarchar50(req.body.longitude);
    await attendanceRecord.save();

    return Helper.response(
      true,
      "Check-out successful",
      attendanceRecord,
      res,
      200,
    );
  } catch (error) {
    console.error("Attendance Error:", error);
    return Helper.response(false, error.message, {}, res, 500);
  }
};

// exports.updateRegularizationStatus = async (req, res) => {
//   const t = await sequelize.transaction();
//   try {
//     const { id, status } = req.body;
//     const approverId = req.users?.id;

//     if (!id || !["approved", "rejected"].includes(status)) {
//       return Helper.response(
//         false,
//         "id and valid status (approved/rejected) are required",
//         {},
//         res,
//         400
//       );
//     }

//     const request = await AttendanceRegularization.findByPk(id, {
//       transaction: t,
//     });

//     if (!request) {
//       return Helper.response(false, "Request not found", {}, res, 404);
//     }

//     // Update status of the regularization request
//     request.status = status;
//     request.approverId = approverId;
//     request.approvedAt = new Date();
//     await request.save({ transaction: t });

//     if (status === "approved") {
//       const attendanceDate = request.attendanceDate; // "2025-10-06"
//       const dateObj = new Date(attendanceDate);

//       const month = dateObj.getMonth() + 1;
//       const year = dateObj.getFullYear();

//       const formatDateTime = (rawTime, baseDate) => {
//         if (!rawTime) return null;

//         // rawTime may be: "2025-10-06 09:12:00" OR "09:12:00"
//         let timePart = rawTime.includes(" ") ? rawTime.split(" ")[1] : rawTime;

//         // Safety: ensure HH:mm:ss format
//         if (timePart.length === 5) timePart += ":00";

//         const finalString = `${baseDate} ${timePart}`; // "2025-10-06 09:12:00"
//         return finalString;
//       };

//       const checkIn = formatDateTime(request.inTimeRequested, attendanceDate);
//       const checkOut = formatDateTime(request.outTimeRequested, attendanceDate);

//       const existingAttendance = await attendance.findOne({
//         where: {
//           employeeId: request.employeeId,
//           date: attendanceDate,
//           tenantId: request.tenantId,
//         },
//         transaction: t,
//       });

//       if (existingAttendance) {
//         await attendance.update(
//           {
//             check_in_time: checkIn || existingAttendance.check_in_time,
//             check_out_time: checkOut || existingAttendance.check_out_time,
//             updatedBy: approverId,
//           },
//           {
//             where: {
//               employeeId: request.employeeId,
//               date: attendanceDate,
//               tenantId: request.tenantId,
//             },
//             transaction: t,
//           }
//         );
//       } else {
//         await attendance.create(
//           {
//             id: uuidv4(),
//             tenantId: request.tenantId,
//             employeeId: request.employeeId,
//             ip_address: "REGULARIZATION",
//             date: attendanceDate,
//             month,
//             year,
//             check_in_time: checkIn,
//             check_out_time: checkOut,
//             is_present: true,
//             createdBy: approverId,
//           },
//           { transaction: t }
//         );
//       }
//     }

//     await t.commit();
//     return Helper.response(true, "Updated successfully", {}, res, 200);
//   } catch (err) {
//     await t.rollback();
//     return Helper.response(false, err.message, {}, res, 500);
//   }
// };

exports.addAppReimbursement = async (req, res) => {
  const t = await sequelize.transaction(); // start transaction
  try {
    if (!req.files || req.files.length == 0) {
      return res.status(400).json({ message: "No files uploaded" });
    }

    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    const reimbursementData = await reimbursement.create(
      {
        tenantId: req.users.tenantId,
        employeeId: req.users.id,
        fromDate: req.body.fromDate,
        toDate: req.body.toDate,
        amount: req.body.amount,
        branchId,
        remark: req.body.remark,
        createdBy: req.users.id,
        updatedBy: req.users.id,
        status: "pending",
      },
      { transaction: t },
    );

    const createdDocs = [];
    for (const file of req.files) {
      const newFile = await ReimbursementFile.create(
        {
          reimbursementId: reimbursementData.id,
          image: file.filename,
          tenantId: req.users.tenantId,
          branchId,
          doc_type: file.mimetype,
          filePath: file.path,
          createdBy: req.users.id,
          updatedBy: req.users.id,
          status: "pending",
        },
        { transaction: t },
      );

      createdDocs.push(newFile);
    }

    await t.commit();

    await writeAudit({
      req,
      actionType: "REIMBURSEMENT_CREATE",
      referenceId: reimbursementData.id,
      employeeId: reimbursementData.employeeId,
      oldValue: null,
      newValue: { ...toPlain(reimbursementData), files: createdDocs.map((f) => f.image) },
      remarks: `Reimbursement added: ${reimbursementData.amount}`,
    });

    return res.status(200).json({
      status: true,
      message: "Reimbursement added successfully",
      data: {
        reimbursement: reimbursementData,
        files: createdDocs,
      },
    });
  } catch (error) {
    await t.rollback();
    console.error("Error adding reimbursement:", error);
    return res.status(500).json({ status: false, message: error.message });
  }
};

exports.reimbursementList = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const employeeId = req.users?.id;
    const branchId = req.users && req.users.branchId;
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, "User Not Found", [], res, 404);
    }
    const ReimbursementData = await reimbursement.findAll({
      where: { tenantId, employeeId, branchId },
      order: [["createdAt", "DESC"]],
      raw: true,
    });

    const data = await Promise.all(
      ReimbursementData.map(async (item) => {
        const EmployeeName = await empPersonal.findOne({
          where: {
            id: item?.employeeId,
            tenantId: req.users?.tenantId,
            branchId,
          },
        });
        const reimbursmentdFile = await ReimbursementFile.findAll({
          where: {
            reimbursementId: item?.id,
            tenantId: req.users?.tenantId,
            branchId,
          },
        });
        let files = reimbursmentdFile.map((file) => ({
          id: file.id,
          image: file.image,
          doc_type: file.doc_type,
          filePath: file.filePath,
        }));
        return {
          ...item,
          employee_name: `${EmployeeName?.firstName} ${EmployeeName?.lastName}`,
          files: files,
        };
      }),
    );

    return Helper.response(true, "Reimbursement List Found", data, res, 200);
  } catch (error) {
    console.error("Error fetching Reimbursement List:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

/** Team reimbursements — manager/director/teamleader/Senior Accountant: all branch records; others: own only.
 *  Accepts optional body param `status` (e.g. "pending", "recommended", "approved", "rejected") for filtering.
 */
exports.getTeamReimbursements = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const employeeId = req.users?.id;
    const branchId = req.users?.branchId;
    const role = (req.users?.role || '').toLowerCase();
    const statusFilter = req.body?.status || req.query?.status || null;

    if (!branchId || branchId === 'null') {
      return Helper.response(false, 'branchId is required!', {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, 'User Not Found', [], res, 404);
    }

    // Check if the employee holds a "Senior Accountant" designation
    let isSeniorAccountant = false;
    const empInfo = await empPersonal.findByPk(employeeId, { attributes: ['designationId'], raw: true });
    if (empInfo?.designationId) {
      const desig = await Designation.findByPk(empInfo.designationId, { attributes: ['name'], raw: true });
      isSeniorAccountant = (desig?.name || '').toLowerCase().trim() === 'senior accountant';
    }

    const isTeamRole = role === 'manager' || role === 'director' || role === 'teamleader' || isSeniorAccountant;
    const where = isTeamRole
      ? { tenantId, branchId }
      : { tenantId, branchId, employeeId };

    if (statusFilter && statusFilter !== 'all') {
      where.status = statusFilter;
    }

    const rows = await reimbursement.findAll({
      where,
      order: [['createdAt', 'DESC']],
      raw: true,
    });

    const data = await Promise.all(
      rows.map(async (item) => {
        const emp = await empPersonal.findOne({
          where: { id: item.employeeId, tenantId },
          attributes: ['firstName', 'lastName'],
          raw: true,
        });
        const files = await ReimbursementFile.findAll({
          where: { reimbursementId: item.id, tenantId, branchId },
          attributes: ['id', 'image', 'doc_type'],
          raw: true,
        });
        return {
          ...item,
          employee_name: emp ? `${emp.firstName} ${emp.lastName}` : '—',
          files,
        };
      }),
    );

    return Helper.response(true, 'Team Reimbursements Found', data, res, 200);
  } catch (error) {
    console.error('getTeamReimbursements error:', error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

/** Update reimbursement status with role-based restrictions.
 *  Senior Accountant  → can only set status to "recommended"
 *  Manager / Director → can set status to "approved" or "rejected"
 */
exports.updateAppReimbursementStatus = async (req, res) => {
  try {
    const { id, status } = req.body;
    const tenantId = req.users?.tenantId;
    const approverId = req.users?.id;
    const branchId = req.users?.branchId;
    const role = (req.users?.role || '').toLowerCase();

    const validStatuses = ['approved', 'rejected', 'recommended'];
    if (!id || !validStatuses.includes(status)) {
      return Helper.response(false, "id and valid status (approved/rejected/recommended) are required", null, res, 400);
    }

    // Determine if caller is Senior Accountant
    let isSeniorAccountant = false;
    const empInfo = await empPersonal.findByPk(approverId, { attributes: ['designationId'], raw: true });
    if (empInfo?.designationId) {
      const desig = await Designation.findByPk(empInfo.designationId, { attributes: ['name'], raw: true });
      isSeniorAccountant = (desig?.name || '').toLowerCase().trim() === 'senior accountant';
    }

    const isManagerOrDirector = role === 'manager' || role === 'director' || role === 'teamleader';

    // Role-based permission check
    if (isSeniorAccountant && status !== 'recommended') {
      return Helper.response(false, 'Senior Accountant can only recommend reimbursements', null, res, 403);
    }
    if (!isSeniorAccountant && !isManagerOrDirector) {
      return Helper.response(false, 'You do not have permission to update reimbursement status', null, res, 403);
    }
    if (isManagerOrDirector && status === 'recommended') {
      return Helper.response(false, 'Manager/Director cannot set status to recommended', null, res, 403);
    }

    if (await isWorkflowClaim(id)) {
      return Helper.response(false, "This is an expense claim; manage it from Expense Claims", null, res, 200);
    }

    const record = await reimbursement.findOne({ where: { id, tenantId, branchId } });
    if (!record) {
      return Helper.response(false, 'Reimbursement not found', null, res, 404);
    }

    // Senior Accountant can only recommend pending records
    if (isSeniorAccountant && record.status !== 'pending') {
      return Helper.response(false, 'Only pending reimbursements can be recommended', null, res, 400);
    }

    const oldReimbursement = toPlain(record);

    await record.update({ status, updatedBy: approverId, updatedAt: new Date() });

    await writeAudit({
      req,
      actionType: "REIMBURSEMENT_STATUS_UPDATE",
      referenceId: record.id,
      employeeId: record.employeeId,
      oldValue: oldReimbursement,
      newValue: record,
      remarks: `Reimbursement ${status}`,
    });

    return Helper.response(true, `Reimbursement ${status} successfully`, record, res, 200);
  } catch (error) {
    console.error('updateAppReimbursementStatus error:', error);
    return Helper.response(false, error.message, null, res, 500);
  }
};

exports.CompoffData=async(req,res)=>{
  try {
     const tenantId = req.users?.tenantId;
    const employeeId = req.users?.id;
    const branchId = req.users && req.users.branchId;
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    if (!tenantId) {
      return Helper.response(false, "User Not Found", [], res, 404);
    }

    const data=await comp_off.findAll({
      where:{
        employeeId,tenantId,branchId,
        status: "active",
        remainingDays: { [require('sequelize').Op.gt]: 0 },
      },
      raw:true,
      attributes:["earnedDate","id","branchId","employeeId","tenantId","remainingDays","totalDays","status"]
    })
    
    if(data.length==0){
      return Helper.response(false,"No Data Found",{},res,400)
    }
    
    return Helper.response(true,"Data Found Successfully",data,res,200)
  }catch (error) {
    console.error("Error fetching Reimbursement List:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
}

exports.updateAppEmp = async (req, res) => {
  const {
   
    firstName,
    lastName,
    mobile,
    email,
    permanentAddress,
    alternateMobile,
    currentAddress,
    dateOfBirth,
    age,
    gender,
    martialStatus,
    adhaarNo,
    panNo,
    fatherName,
    motherName,
    bloodGroup,
    nationality,
  
    pinCode,
    country,
    city,
    state,
  } = req.body;
console.log(req.body,"body data");

  // const image = req.file ? req.file.filename : null;
const id=req.users.id;
if(!id){  
  return Helper.response(false,"Employee ID is required",[],res,400)
}
  const tenantId = req.users && req.users.tenantId;
  let branchId = req.body?.branchId;
  if (!branchId || branchId == "null") {
    branchId = req.users && req.users.branchId;
  }
  try {
    if (!tenantId) {
      return Helper.response(false, "Tenant ID is required", [], res, 400);
    }
    if (!id) {
      return Helper.response(false, "Employee ID is required", [], res, 400);
    }
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    // const existingEmp = await empPersonal.findOne({ where: { id, tenantId,branchId } });
    const existingEmp = await empPersonal.findOne({ where: { id, tenantId } });

    if (!existingEmp) {
      return Helper.response(false, "Employee not found", [], res, 404);
    }

    if (!id || !tenantId) {
      return Helper.response(
        false,
        "id and tenetId must be provided",
        [],
        res,
        400,
      );
    }

    if (email && !Helper.isValidEmail(email)) {
      return Helper.response(false, "Invalid email format", [], res, 400);
    }

    if (adhaarNo && !Helper.isValidAadhaar(adhaarNo)) {
      return Helper.response(
        false,
        "Invalid Aadhaar number format",
        [],
        res,
        400,
      );
    }

    if (panNo && !Helper.isValidPAN(panNo)) {
      return Helper.response(false, "Invalid PAN number format", [], res, 400);
    }

    if (mobile && !Helper.isValidMobile(mobile)) {
      return Helper.response(
        false,
        "Invalid mobile number format",
        [],
        res,
        400,
      );
    }

    if (dateOfBirth && !Helper.isValidDOB(dateOfBirth)) {
      return Helper.response(
        false,
        "DOB must be in dd/mm/yyyy format",
        [],
        res,
        400,
      );
    }

    if (age && !Helper.isAgeAbove18(age)) {
      return Helper.response(false, "Age must be 18 or above", [], res, 400);
    }

    if (gender) {
      const allowedGender = empPersonal.rawAttributes.gender.values;
      if (!allowedGender.includes(gender)) {
        return Helper.response(
          false,
          `Gender must be one of: ${allowedGender.join(", ")}`,
          {},
          res,
          400,
        );
      }
    }

    if (martialStatus) {
      const allowedMartialStatus =
        empPersonal.rawAttributes.martialStatus.values;
      if (!allowedMartialStatus.includes(martialStatus)) {
        return Helper.response(
          false,
          `Marital Status must be one of: ${allowedMartialStatus.join(", ")}`,
          {},
          res,
          400,
        );
      }
    }

    if (bloodGroup) {
      const allowedBloodGroups = empPersonal.rawAttributes.bloodGroup.values;
      if (!allowedBloodGroups.includes(bloodGroup)) {
        return Helper.response(
          false,
          `Blood Group must be one of: ${allowedBloodGroups.join(", ")}`,
          {},
          res,
          400,
        );
      }
    }

    const updateData = {};

    if (firstName !== undefined) updateData.firstName = firstName;
    if (lastName !== undefined) updateData.lastName = lastName;
    if (mobile !== undefined) updateData.mobile = mobile;
    if (email !== undefined) updateData.email = email;

    if (dateOfBirth !== undefined) {
      updateData.dateOfBirth = dateOfBirth
        ? new Date(dateOfBirth.split("/").reverse().join("-"))
        : null;
    }

    if (age !== undefined) updateData.age = age;
    if (gender !== undefined) updateData.gender = gender;
    if (martialStatus !== undefined) updateData.martialStatus = martialStatus;
    if (adhaarNo !== undefined) updateData.adhaarNo = adhaarNo;
    if (panNo !== undefined) updateData.panNo = panNo;
    if (fatherName !== undefined) updateData.fatherName = fatherName;
    if (motherName !== undefined) updateData.motherName = motherName;
    if (bloodGroup !== undefined) updateData.bloodGroup = bloodGroup;
    if (nationality !== undefined) updateData.nationality = nationality;
    if (pinCode !== undefined) updateData.pinCode = pinCode;
    if (state !== undefined) updateData.state = state;
    if (city !== undefined) updateData.city = city;
    if (country !== undefined) updateData.country = country;
    // if (status !== undefined) updateData.status = status;
    if (permanentAddress !== undefined)
      updateData.permanentAddress = permanentAddress;
    if (alternateMobile !== undefined)
      updateData.alternateMobile = alternateMobile;
    if (currentAddress !== undefined)
      updateData.currentAddress = currentAddress;
    // if (image !== undefined) updateData.profileImage = image;
    // if (empType !== undefined) updateData.empType = empType;
    // if (designationId !== undefined) updateData.designationId = designationId;
    // if (departmentId !== undefined) updateData.departmentId = departmentId;
    // if (shift_id !== undefined) updateData.shift_id = shift_id;
    // if (reportingPersonId !== undefined)
    //   updateData.reportingPersonId = reportingPersonId;
    // if (joiningDate !== undefined) updateData.joiningDate = joiningDate;
    // if (empCode != undefined) updateData.empCode = empCode;
    // if (guarantorName != undefined) updateData.guarantorName = guarantorName;
    // if (empCode !== undefined) updateData.empCode = empCode;
    // if (branchId !== undefined) updateData.branchId = branchId;
    // if(type=='pending_employee'){
    //   updateData.emp_status = emp_status || 'pending'
    // }
    updateData.updatedBy = req.users && req.users.id;
    updateData.deviceId = Helper.getIpAddress(req);
    // updateData.role = role;

    await existingEmp.update(updateData);
    // if (
    //   req.body.branchId !== undefined &&
    //   req.body.branchId !== existingEmp.branchId
    // ) {
    //   await Helper.updateEmployeeBranchEverywhere({
    //     employeeId: id,
    //     tenantId,
    //     newBranchId: req.body.branchId,
    //     updatedBy: req.users.id,
    //   });
    // }

    return Helper.response(
      true,
      "Employee updated successfully",
      existingEmp,
      res,
      200,
    );
  } catch (error) {
    console.error("Error updating employee:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.getEmpLetterDocs = async (req, res) => {
  try {
    const employeeId = req.users.id;
    const tenantId = req.users.tenantId;

    const emp = await empPersonal.findOne({ where: { id: employeeId, tenantId }, raw: true });
    if (!emp) return Helper.response(false, 'Employee not found.', [], res, 404);

    if (emp.status !== 'active') {
      return Helper.response(true, 'Inactive', { active: false }, res, 200);
    }

    const [designation, department, tenant, records] = await Promise.all([
      emp.designationId ? Designation.findOne({ where: { id: emp.designationId, tenantId }, raw: true }) : null,
      emp.departmentId ? Department.findOne({ where: { id: emp.departmentId, tenantId }, raw: true }) : null,
      Tenant.findOne({ where: { id: tenantId }, attributes: ['companyName', 'companyAddress'], raw: true }),
      LetterData.findAll({ where: { employeeId, tenantId, type: ['offer', 'appointment', 'relieving'] } })
    ]);

    const letters = { offer: null, appointment: null, relieving: null };
    records.forEach(r => {
      letters[r.type] = { generated: true, data: r.data, updatedAt: r.updatedAt };
    });

    const empData = {
      firstName: emp.firstName,
      lastName: emp.lastName,
      empCode: emp.empCode,
      gender: emp.gender,
      fatherName: emp.fatherName,
      permanentAddress: emp.permanentAddress,
      joiningDate: emp.joiningDate,
      designation: designation?.name || '',
      department: department?.name || ''
    };

    const tenantData = {
      companyName: tenant?.companyName || '',
      companyAddress: tenant?.companyAddress || ''
    };

    let approvedDocuments = [];
    try {
      const approved = await require('./letterApproval').approvedForEmployee(tenantId, employeeId);
      approvedDocuments = approved.items || [];
    } catch (err) {
      console.error('approved documents for employee:', err?.message || err);
    }

    return Helper.response(true, 'Success', { active: true, letters, emp: empData, tenant: tenantData, approvedDocuments }, res, 200);
  } catch (error) {
    console.error('getEmpLetterDocs error:', error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.getAppHandbook = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    if (!tenantId) return Helper.response(false, 'User Not Found', {}, res, 404);

    const tenant = await Tenant.findOne({ where: { id: tenantId }, attributes: ['handbook'], raw: true });
    const handbook = tenant?.handbook || null;
    const url = handbook ? `${process.env.BASE_URL}/upload/${handbook}` : null;
    return Helper.response(true, 'Handbook fetched', { url, filename: handbook }, res, 200);
  } catch (error) {
    console.error('getAppHandbook error:', error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

/** Company-wide insurance policy — visible to all employees (mobile / portal) */
exports.getAppInsurancePolicy = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    if (!tenantId) return Helper.response(false, 'User Not Found', {}, res, 404);

    const tenant = await Tenant.findOne({ where: { id: tenantId }, attributes: ['insurancePolicy'], raw: true });
    const insurancePolicy = tenant?.insurancePolicy || null;
    const url = insurancePolicy ? `${process.env.BASE_URL}/upload/${insurancePolicy}` : null;
    return Helper.response(true, 'Insurance policy fetched', { url, filename: insurancePolicy }, res, 200);
  } catch (error) {
    console.error('getAppInsurancePolicy error:', error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.saveEmpLetterSignature = async (req, res) => {
  try {
    const employeeId = req.users.id;
    const tenantId = req.users.tenantId;
    const { signature } = req.body;
    if (!signature) return Helper.response(false, 'Signature is required.', [], res, 400);

    const record = await LetterData.findOne({ where: { employeeId, tenantId, type: 'appointment' } });
    if (!record) return Helper.response(false, 'Appointment letter not found. Please contact HR.', [], res, 404);

    const existing = record.data || {};
    await record.update({ data: { ...existing, signature } });
    return Helper.response(true, 'Signature saved successfully.', {}, res, 200);
  } catch (error) {
    console.error('saveEmpLetterSignature error:', error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};


exports.uploadEmpImage = async (req, res) => {
  // const { id } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const image = req.file ? req.file.filename : null;
  const branchId = req.users && req.users.branchId;
  if (!tenantId || !branchId) {
    if (image) unlinkProfileImage(image);
    return Helper.response(
      false,
      "Branch Id ,Tenant ID and Employee ID are required",
      [],
      res,
      400,
    );
  }
 const employeeId = req.users.id;
  if (!image) {
    return Helper.response(false, "No image uploaded", [], res, 400);
  }

  try {
    const emp = await empPersonal.findOne({
      where: { id:employeeId},
    });
    if (!emp) {
      unlinkProfileImage(image);
      return Helper.response(false, "Employee not found", [], res, 404);
    }

    const finalName = renameProfileImageToEmpId(
      req.file?.path || image,
      employeeId,
    );
    if (!finalName) {
      unlinkProfileImage(req.file?.path || image);
      return Helper.response(false, "Failed to save profile image", [], res, 500);
    }

    if (emp?.profileImage && emp.profileImage !== finalName) {
      unlinkProfileImage(emp.profileImage);
    }

    emp.profileImage = finalName;
    emp.updatedBy = req.users && req.users.id;
    await emp.save();

    return Helper.response(
      true,
      "Profile image updated successfully",
      emp,
      res,
      200,
    );
  } catch (error) {
    console.error("Error uploading profile image:", error);

    if (image) unlinkProfileImage(req.file?.path || image);
    return Helper.response(false, "Internal server error", [], res, 500);
  }
};

exports.getEmployeeUploadedImage = async (req, res) => {
  const { id } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;
  if (!tenantId || !id || !branchId) {
    return Helper.response(
      false,
      "branch Id,Tenant ID and Employee ID are required",
      [],
      res,
      400,
    );
  }

  try {
    const emp = await empPersonal.findOne({
      where: { id, tenantId, status: "active", branchId },
    });
    if (!emp) {
      return Helper.response(false, "Employee not found", [], res, 404);
    }

    if (!emp.profileImage) {
      return Helper.response(
        false,
        "No profile image found for this employee",
        [],
        res,
        404,
      );
    }

    const imagePath = resolveProfileImagePath(emp.profileImage);
    if (imagePath && fs.existsSync(imagePath)) {
      return Helper.response(
        true,
        "Profile image fetched successfully",
        emp.profileImage,
        res,
        200,
      );
    } else {
      return Helper.response(
        false,
        "Profile image file does not exist",
        [],
        res,
        404,
      );
    }
  } catch (error) {
    console.error("Error fetching profile image:", error);
    return Helper.response(false, "Internal server error", [], res, 500);
  }
};

exports.markNotificationsRead = async (req, res) => {
  try {
    const userId = req.users?.id;
    const tenantId = req.users?.tenantId;
    const branchId = req.users?.branchId;
    const items = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!userId || !tenantId) {
      return Helper.response(false, "User Not Found", {}, res, 404);
    }
    if (!items.length) {
      return Helper.response(false, "items required", {}, res, 400);
    }

    // Always same format (date-only) — avoid "27/02/2026, 07:55 PM" vs "27/02/2026"
    const normalizeSnap = (v) =>
      String(v || "")
        .split(",")[0]
        .trim();

    for (const it of items) {
      const snap = normalizeSnap(it.updatedAt);

      const existing = await notification_reads.findOne({
        where: {
          userId,
          tenantId,
          refType: "leave",
          refId: it.id,
          status: String(it.status || "").toLowerCase(),
          updatedAtSnapshot: snap,
        },
      });

      if (!existing) {
        await notification_reads.create({
          userId,
          tenantId,
          branchId,
          refType: "leave",
          refId: it.id,
          status: String(it.status || "").toLowerCase(),
          updatedAtSnapshot: snap,
          readAt: new Date(),
        });
      }
    }

    return Helper.response(true, "Marked as read", {}, res, 200);
  } catch (e) {
    return Helper.response(false, e.message, {}, res, 500);
  }
};

/** Logged-in user's leaves filtered by leave type and status (pending / cancel / recommend). */
exports.statusWiseLeaveList = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const employeeId = req.users?.id;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  if (!tenantId || !employeeId) {
    return Helper.response(false, "User Not Found", [], res, 404);
  }

  const statusInput = String(req.body?.status || "").trim().toLowerCase();

  if (!statusInput) {
    return Helper.response(false, "status is required", [], res, 400);
  }

  const statusMap = {
    pending: ["pending"],
    recommend: ["recommended"],
    recommended: ["recommended"],
    cancel: ["rejected", "self_declined"],
    cancelled: ["rejected", "self_declined"],
    canceled: ["rejected", "self_declined"],
  };
  const statuses = statusMap[statusInput] || [statusInput];

  try {
    const leaves = await leave_application.findAll({
      where: {
        tenantId,
        employeeId,
        branchId,
        status: { [Op.in]: statuses },
      },
      order: [["appliedOn", "DESC"]],
      raw: true,
    });

    const leaveTypes = await leaveMaster.findAll({
      where: { tenantId },
      attributes: ["id", "leaveName", "leaveCode"],
      raw: true,
    });
    const leaveTypeMap = new Map(leaveTypes.map((lt) => [String(lt.id), lt]));

    const data = leaves.map((item) => {
      const leaveType = leaveTypeMap.get(String(item.leaveTypeId));
      return {
        ...item,
        leaveName: leaveType?.leaveName ?? null,
        leaveCode: leaveType?.leaveCode ?? null,
      };
    });

    return Helper.response(true, "Status wise leave list fetched", data, res, 200);
  } catch (error) {
    console.error("Error fetching status wise leave list:", error);
    return Helper.response(false, error.message, [], res, 500);
  }
};

// exports.getMyLeaveHistory = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const employeeId = req.users?.id;
//   const branchId = req.users?.branchId;

//   if (!tenantId || !branchId || branchId === "null") {
//     return Helper.response(false, "Required fields missing", [], res, 400);
//   }

//   try {
//     const { leaveTypeId, month, year } = req.body || {};

//     const andClauses = [];
//     if (year) andClauses.push(where(fn("EXTRACT", literal('YEAR FROM "fromDate"')), year));
//     if (month) andClauses.push(where(fn("EXTRACT", literal('MONTH FROM "fromDate"')), month));

//     const whereClause = {
//       tenantId,
//       employeeId,
//       branchId,
//       ...(leaveTypeId && { leaveTypeId }),
//       ...(andClauses.length > 0 && { [Op.and]: andClauses }),
//     };

//     const leaves = await leave_application.findAll({
//       where: whereClause,
//       order: [["fromDate", "DESC"]],
//       raw: true,
//     });

//     const leaveTypes = await leaveMaster.findAll({
//       where: { tenantId },
//       attributes: ["id", "leaveName", "leaveCode"],
//       raw: true,
//     });
//     const ltMap = Object.fromEntries(leaveTypes.map((l) => [l.id, l]));

//     const data = leaves.map((l) => ({
//       ...l,
//       leaveName: ltMap[l.leaveTypeId]?.leaveName ?? null,
//       leaveCode: ltMap[l.leaveTypeId]?.leaveCode ?? null,
//     }));

//     return Helper.response(true, "Leave history fetched", data, res, 200);
//   } catch (error) {
//     console.error("Error fetching leave history:", error);
//     return Helper.response(false, error.message, [], res, 500);
//   }
// };

// /** Pending leaves for the logged-in user and their team. Same path for every role. */
// exports.getPendingLeaveList = async (req, res) => {
//   try {
//     const tenantId = req.users?.tenantId;
//     const userId = req.users?.id;
//     const branchId = req.users?.branchId;

//     if (!tenantId || !userId) {
//       return Helper.response(false, "User Not Found", {}, res, 404);
//     }
//     if (!branchId || branchId === "null") {
//       return Helper.response(false, "branchId is required!", {}, res, 200);
//     }

//     const teamIds = [
//       ...new Set(await Helper.getAllSubordinates(userId, branchId, tenantId)),
//     ].filter((id) => id && id !== userId);

//     const [myLeaves, teamLeaves] = await Promise.all([
//       leave_application.findAll({
//         where: {
//           tenantId,
//           branchId,
//           employeeId: userId,
//           status: "pending",
//         },
//         order: [["appliedOn", "DESC"]],
//         raw: true,
//       }),
//       teamIds.length
//         ? leave_application.findAll({
//             where: {
//               tenantId,
//               branchId,
//               employeeId: { [Op.in]: teamIds },
//               status: "pending",
//             },
//             order: [["appliedOn", "DESC"]],
//             raw: true,
//           })
//         : [],
//     ]);

//     const applications = [...myLeaves, ...teamLeaves];
//     const employeeIds = [...new Set(applications.map((l) => l.employeeId))];

//     const [employees, branches, leaveTypes] = await Promise.all([
//       employeeIds.length
//         ? empPersonal.findAll({
//             where: { id: { [Op.in]: employeeIds }, tenantId },
//             attributes: ["id", "firstName", "lastName", "empCode", "branchId"],
//             raw: true,
//           })
//         : [],
//       branch.findAll({ attributes: ["id", "name"], raw: true }),
//       leaveMaster.findAll({
//         where: { tenantId },
//         attributes: ["id", "leaveName", "leaveCode"],
//         raw: true,
//       }),
//     ]);

//     const mapLeave = (item) => {
//       const employee = employees.find((e) => e.id === item.employeeId);
//       const branchData = branches.find((b) => b.id === employee?.branchId);
//       const leaveType = leaveTypes.find((l) => l.id === item.leaveTypeId);
//       return {
//         ...item,
//         empCode: employee?.empCode ?? null,
//         employeeName:
//           `${employee?.firstName ?? ""} ${employee?.lastName ?? ""}`.trim(),
//         branchName: branchData?.name ?? null,
//         leaveName: leaveType?.leaveName ?? null,
//         leaveCode: leaveType?.leaveCode ?? null,
//       };
//     };

//     return Helper.response(
//       true,
//       "Pending leave list fetched successfully",
//       {
//         myLeaveList: myLeaves.map(mapLeave),
//         teamLeaveList: teamLeaves.map(mapLeave),
//       },
//       res,
//       200,
//     );
//   } catch (error) {
//     console.error("Error fetching pending leave list:", error);
//     return Helper.response(false, error.message, {}, res, 500);
//   }
// };