const { Op, where, fn, col, and } = require("sequelize");
const attendance = require("../../models/attendance");
const empPersonal = require("../../models/empPersonal");
const moment = require("moment");
const Shift = require("../../models/shift");
const Helper = require("../../helper/helper");
const WeekOff = require("../../helper/weekOff");
const attendanceSetting = require("../../models/attendanceSetting");
const leave_application = require("../../models/leave_application");
const Basic = require("../../models/basic");
const leave_balance = require("../../models/leaveBalance");
const holiday = require("../../models/holiday");
const allowance = require("../../models/allowance");
const deductionS = require("../../models/deductions");
const bill_info = require("../../models/bill_info");
const bill = require("../../models/bill");
const Designation = require("../../models/designation");
const MasterComponents = require("../../models/master_components");
const sequelize = require("../../connection/connection");
const EmploymentType = require("../../models/employmentType");
const Departments = require("../../models/department");
const bankAccnt = require("../../models/bankAccnt");
const leaveMaster = require("../../models/leaveMaster");
const HolidayType = require("../../models/HolidayType");
const comp_off = require("../../models/comp_off");
const { literal } = require("sequelize");
const { writeAudit } = require("../../helper/auditLog");
const { markArrearsPaid } = require("./arrear");
const { casualLeaveCreditForMonth, loadLeaveCreditSettings } = require("../../helper/initialCasualLeave");


const dayMap = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

// Shift TIME from Postgres is "HH:mm:ss". Also accept "HH:mm" and "h:mm AM/PM"
// so an Afternoon start like 14:00 or 2:00 PM stays 14:00 on that attendance date.
const clockOnDate = (dayStr, raw) => {
  if (raw == null || raw === "") return null;
  let s = raw instanceof Date ? moment(raw).format("HH:mm:ss") : String(raw).trim();
  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])$/);
  if (ampm) {
    let hh = parseInt(ampm[1], 10);
    if (ampm[4].toUpperCase() === "PM" && hh < 12) hh += 12;
    if (ampm[4].toUpperCase() === "AM" && hh === 12) hh = 0;
    s = `${String(hh).padStart(2, "0")}:${ampm[2]}:${ampm[3] || "00"}`;
  }
  const hm = s.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!hm) return null;
  const clock = `${String(hm[1]).padStart(2, "0")}:${hm[2]}:${hm[3] || "00"}`;
  const parsed = moment(`${dayStr} ${clock}`, "YYYY-MM-DD HH:mm:ss", true);
  return parsed.isValid() ? parsed : null;
};

// Afternoon/Night shifts end after midnight, but the punch-out is often saved
// on the same attendance date (14:00 in, 00:00 out). That 00:00 is the end of
// the shift, not the morning before check-in. Move it to the next day only
// when the shift itself crosses midnight.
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
//commented by me
// exports.calculateAttendance = async (req, res) => {
//     const { employeeId, month, year } = req.body;
//     const tenantId = req.users && req.users.tenantId;

//     if (!tenantId || !employeeId) {
//         return Helper.response(false, "TenantId and employeeId required", [], res, 400);
//     }

//     try {
//         // Attendance setting
//         const deduction = await attendanceSetting.findOne({ where: { tenantId } });
//         const GRACE_MINUTES = deduction.graceMinutes;
//         const HALF_DAY_THRESHOLD = deduction.halfdayToAbsentMin; // hours
//         const HALF_DAY_CUTOFF_MINUTES = deduction.halfDayThreshold; // minutes
//         const lateAllowanceMin = deduction.lateAllowanceMin;
//         const CtcValue= await Basic.findOne({
//           where:{
//             tenantId,
//             employeeId:employeeId,
//             dependent:'CTC',
//             status:'active'
//           }
//         })
//        const totalCTC =CtcValue?.amount
//         // Dates
//         const startDate = moment(`${year}-${String(month).padStart(2, '0')}-01`, "YYYY-MM-DD").startOf('month');
//         const endDate = moment(startDate).endOf('month');
//         const totalDaysInMonth = endDate.date();
//         const perMonthSalary = totalCTC / 12;
//         const perDaySalary = perMonthSalary / totalDaysInMonth;

//         // Approved Leaves Map
//         const leaveRecords = await leave_application.findAll({
//             where: {
//                 employeeId: employeeId,
//                 status: 'approved',
//                 [Op.or]: [
//                     {
//                         fromDate: {
//                             [Op.between]: [startDate.format('YYYY-MM-DD'), endDate.format('YYYY-MM-DD')]
//                         }
//                     },
//                     {
//                         toDate: {
//                             [Op.between]: [startDate.format('YYYY-MM-DD'), endDate.format('YYYY-MM-DD')]
//                         }
//                     },
//                     {
//                         fromDate: { [Op.lte]: startDate.format('YYYY-MM-DD') },
//                         toDate: { [Op.gte]: endDate.format('YYYY-MM-DD') }
//                     }
//                 ]
//             },
//             raw: true
//         });

//         const leaveDateMap = {};
//         for (const leave of leaveRecords) {
//             const leaveStart = moment(leave.fromDate);
//             const leaveEnd = moment(leave.toDate);
//             for (let d = moment(leaveStart); d <= leaveEnd; d.add(1, 'days')) {
//                 const dateKey = d.format('YYYY-MM-DD');
//                 leaveDateMap[dateKey] = leave.duration_type || 'full'; // full, first_half, second_half
//             }
//         }

//         // Collect working days with shifts
//         const workingDays = [];
//         let dynamicWorkingDays = 0;

//         for (let d = moment(startDate); d <= endDate; d.add(1, 'days')) {
//             const dayName = d.format('dddd');
//             const shift = await Shift.findOne({
//                 where: {
//                     day_of_week: dayName,
//                     status: 'active',
//                     tenantId
//                 },
//                 raw: true
//             });

//             workingDays.push({ date: d.clone(), shift });
//             dynamicWorkingDays++;
//         }

//         let fullDays = 0;
//         let halfDays = 0;
//         let lateDays = 0;
//         let graceLateCount = 0;
//         let absentDays = 0;

//         for (let entry of workingDays) {
//             const date = entry.date;
//             const shift = entry.shift;
//             const dayStr = date.format("YYYY-MM-DD");

//             const startOfDayUTC = `${dayStr} 00:00:00`;
//             const endOfDayUTC = `${dayStr} 23:59:59`;

//             if (!shift || shift.is_week_off) {
//                 fullDays++;
//                 continue;
//             }

//             const attendances = await attendance.findOne({
//                 where: {
//                     employeeId,
//                     check_in_time: {
//                         [Op.between]: [startOfDayUTC, endOfDayUTC],
//                     }
//                 },
//                 raw: true
//             });

//             if (!attendances || !attendances.check_in_time || !attendances.check_out_time) {
//                 const leaveType = leaveDateMap[dayStr];

//                 if (leaveType === 'full') {
//                     fullDays++;
//                 } else if (leaveType === 'first_half' || leaveType === 'second_half') {
//                     halfDays++;
//                 } else {
//                     absentDays++;
//                 }
//                 continue;
//             }

//             const shiftStart = moment(`${dayStr} ${shift.startTime}`, "YYYY-MM-DD HH:mm:ss");
//             const checkIn = moment(attendances.check_in_time);
//             const checkOut = moment(attendances.check_out_time);
//             const workedHours = moment.duration(checkOut.diff(checkIn)).asHours();
//             const graceTime = shiftStart.clone().add(GRACE_MINUTES, 'minutes');
//             const halfDayTime = shiftStart.clone().add(HALF_DAY_CUTOFF_MINUTES, 'minutes');

//             if (workedHours < HALF_DAY_THRESHOLD) {
//                 absentDays++;
//                 continue;
//             }

//             if (checkIn.isAfter(halfDayTime)) {
//                 halfDays++;
//             } else if (checkIn.isAfter(graceTime)) {
//                 lateDays++;
//                 if (graceLateCount < lateAllowanceMin) {
//                     graceLateCount++;
//                     fullDays++;
//                 } else {
//                     halfDays++;
//                 }
//             } else {
//                 if (workedHours < parseFloat(shift.workingHours)) {
//                     halfDays++;
//                 } else {
//                     fullDays++;
//                 }
//             }
//         }

//         const basePay = (fullDays * perDaySalary) + (halfDays * perDaySalary * 0.5);

//         const totalLeaveDays = Object.values(leaveDateMap).reduce((acc, type) => {
//             return acc + (type === 'full' ? 1 : 0.5);
//         }, 0);

//         return Helper.response(true, "Attendance summary", {
//             employeeId,
//             month,
//             year,
//             fullDays,
//             halfDays,
//             lateDays,
//             graceLateUsed: graceLateCount,
//             absentDays,
//             totalWorkingDays: dynamicWorkingDays,
//             totalDaysInMonth,
//             perDaySalary: perDaySalary.toFixed(2),
//             totalLeaveDays,
//             basePay: basePay.toFixed(2),
//             totalDeduction: (perMonthSalary - basePay).toFixed(2)
//         }, res, 200);

//     } catch (error) {
//         console.error("Attendance calculation error:", error);
//         return Helper.response(false, error?.message, [], res, 500);
//     }
// };

// exports.calculateAttendance = async (req, res) => {
//     const { employeeId, month, year, totalCTC } = req.body;
//     const tenantId = req.users && req.users.tenantId;
//     const perMonthSalary = totalCTC / 12;

//     const GRACE_MINUTES = 15;
//     const HALF_DAY_THRESHOLD = 4; // in hours
//     const HALF_DAY_CUTOFF_MINUTES = 45; // a
//     const lateAllowanceMin = 3

//     if (!tenantId || !employeeId) {
//         return Helper.response(false, "TenantId and employeeId required", [], res, 400);
//     }

//     try {
//         const startDate = moment(`${year}-${month}-01`, "YYYY-MM-DD").startOf('month');
//         const endDate = moment(startDate).endOf('month');

//         const workingDays = [];
//         let dynamicWorkingDays = 0;

//         for (let d = moment(startDate); d <= endDate; d.add(1, 'days')) {
//             if (d.day() === 0) continue; // Skip Sundays

//             const shift = await Shift.findOne({
//                 where: {
//                     day_of_week: d.format('dddd'),
//                     status: 'active',
//                     tenantId
//                 },
//                 raw: true
//             });

//             if (!shift || shift.is_week_off) continue;

//             workingDays.push(d.clone());
//             dynamicWorkingDays++;
//         }

//         console.log("Working Days:", workingDays.map(d => d.format("YYYY-MM-DD")));

//         let fullDays = 0;
//         let halfDays = 0;
//         let lateDays = 0;
//         let graceLateCount = 0;
//         let absentDays = 0;

//         for (let date of workingDays) {
//             const day_of_week = date.format('dddd');

//             const shift = await Shift.findOne({
//                 where: {
//                     day_of_week,
//                     status: 'active',
//                     tenantId
//                 },
//                 raw: true
//             });

//             if (!shift || shift.is_week_off) continue;

//             console.log(date.format("YYYY-MM-DD HH:mm:ss"), 'ffffffff')

//             const startOfDayUTC = date.format("YYYY-MM-DD 00:00:00");

//             const endOfDayUTC = date.format("YYYY-MM-DD 23:59:59");

//             const attendances = await attendance.findOne({
//                 where: {
//                     employeeId,
//                     check_in_time: {
//                         [Op.between]: [startOfDayUTC, endOfDayUTC],
//                     }
//                 },
//                 raw: true
//             });

//             if (!attendances || !attendances.check_in_time || !attendances.check_out_time) {
//                 console.warn("Invalid or missing attendance for date", date.format("YYYY-MM-DD"), attendances);
//                 absentDays++;
//                 continue;
//             }

//             const shiftStart = moment(`${date.format("YYYY-MM-DD")} ${shift.startTime}`, "YYYY-MM-DD HH:mm:ss");
//             const checkIn = moment(attendances.check_in_time);
//             const checkOut = moment(attendances.check_out_time);
//             const workedHours = moment.duration(checkOut.diff(checkIn)).asHours();
//             const rawLateByMinutes = Math.floor(moment.duration(checkIn.diff(shiftStart)).asMinutes());

//             const graceTime = shiftStart.clone().add(GRACE_MINUTES, 'minutes');
//             const halfDayTime = shiftStart.clone().add(HALF_DAY_CUTOFF_MINUTES, 'minutes');

//             if (workedHours < HALF_DAY_THRESHOLD) {
//                 absentDays++;
//                 continue;
//             }
//             // After 09:45 → always half-day
//             if (checkIn.isAfter(halfDayTime)) {
//                 halfDays++;
//             } else if (checkIn.isAfter(graceTime)) {
//                 // After 09:15 but before 09:45
//                 lateDays++;
//                 if (graceLateCount < lateAllowanceMin) {
//                     graceLateCount++;
//                     fullDays++;
//                 } else {
//                     halfDays++;
//                 }
//             } else {
//                 // On or before 09:15
//                 if (workedHours < parseFloat(shift.workingHours)) {
//                     halfDays++;
//                 } else {
//                     fullDays++;
//                 }
//             }
//         }

//         const perDaySalary = perMonthSalary / dynamicWorkingDays;
//         const basePay = (fullDays * perDaySalary) + (halfDays * perDaySalary * 0.5);

//         return Helper.response(true, "Attendance summary", {
//             employeeId,
//             month,
//             year,
//             fullDays,
//             halfDays,
//             lateDays,
//             graceLateUsed: graceLateCount,
//             absentDays,
//             totalWorkingDays: dynamicWorkingDays,
//             basePay: basePay.toFixed(2)
//         }, res, 200);

//     } catch (error) {
//         console.error("Attendance calculation error:", error);
//         return Helper.response(false, "Internal Server Error", [], res, 500);
//     }
// };

// exports.calculateAttendance = async (req, res) => {
//     const { employeeId, month, year, totalCTC } = req.body;
//     const tenantId = req.users && req.users.tenantId;

//     const deduction = await attendanceSetting.findOne({ where: { tenantId } });
//     const GRACE_MINUTES = deduction.lateAllowanceMin;
//     const HALF_DAY_THRESHOLD = deduction.halfdayToAbsentMin; // in hours
//     const HALF_DAY_CUTOFF_MINUTES = deduction.halfDayThreshold; // in minutes
//     const lateAllowanceMin = deduction.lateAllowanceMin;

//     if (!tenantId || !employeeId) {
//         return Helper.response(false, "TenantId and employeeId required", [], res, 400);
//     }

//     try {
//         const startDate = moment(`${year}-${month}-01`, "YYYY-MM-DD").startOf('month');
//         const endDate = moment(startDate).endOf('month');

//         const totalDaysInMonth = endDate.date(); //
//         const perMonthSalary = totalCTC / 12;
//         // base salary for 31 days, not only working
//         const perDaySalary = perMonthSalary / totalDaysInMonth;

//         const workingDays = [];
//         let dynamicWorkingDays = 0;

//         for (let d = moment(startDate); d <= endDate; d.add(1, 'days')) {
//             const dayName = d.format('dddd');

//             const shift = await Shift.findOne({
//                 where: {
//                     day_of_week: dayName,
//                     status: 'active',
//                     tenantId
//                 },
//                 raw: true
//             });

//             // Even if shift is week off, we count the day to track attendance for pay
//             workingDays.push({ date: d.clone(), shift });
//             dynamicWorkingDays++; // Total calendar days for attendance scan
//         }

//         let fullDays = 0;
//         let halfDays = 0;
//         let lateDays = 0;
//         let graceLateCount = 0;
//         let absentDays = 0;

//         for (let entry of workingDays) {
//             const date = entry.date;
//             const shift = entry.shift;

//             const dayStr = date.format("YYYY-MM-DD");

//             const startOfDayUTC = dayStr + " 00:00:00";
//             const endOfDayUTC = dayStr + " 23:59:59";

//             if (!shift || shift.is_week_off) {
//                 fullDays++; // Treat week-offs as paid by default
//                 continue;
//             }

//             const attendances = await attendance.findOne({
//                 where: {
//                     employeeId,
//                     check_in_time: {
//                         [Op.between]: [startOfDayUTC, endOfDayUTC],
//                     }
//                 },
//                 raw: true
//             });

//             if (!attendances || !attendances.check_in_time || !attendances.check_out_time) {
//                 absentDays++;
//                 continue;
//             }

//             const shiftStart = moment(`${dayStr} ${shift.startTime}`, "YYYY-MM-DD HH:mm:ss");
//             const checkIn = moment(attendances.check_in_time);
//             const checkOut = moment(attendances.check_out_time);
//             const workedHours = moment.duration(checkOut.diff(checkIn)).asHours();
//             const graceTime = shiftStart.clone().add(GRACE_MINUTES, 'minutes');
//             const halfDayTime = shiftStart.clone().add(HALF_DAY_CUTOFF_MINUTES, 'minutes');

//             if (workedHours < HALF_DAY_THRESHOLD) {
//                 absentDays++;
//                 continue;
//             }

//             if (checkIn.isAfter(halfDayTime)) {
//                 halfDays++;
//             } else if (checkIn.isAfter(graceTime)) {
//                 lateDays++;
//                 if (graceLateCount < lateAllowanceMin) {
//                     graceLateCount++;
//                     fullDays++;
//                 } else {
//                     halfDays++;
//                 }
//             } else {
//                 if (workedHours < parseFloat(shift.workingHours)) {
//                     halfDays++;
//                 } else {
//                     fullDays++;
//                 }
//             }
//         }

//         const basePay = (fullDays * perDaySalary) + (halfDays * perDaySalary * 0.5);

//         return Helper.response(true, "Attendance summary", {
//             employeeId,
//             month,
//             year,
//             fullDays,
//             halfDays,
//             lateDays,
//             graceLateUsed: graceLateCount,
//             absentDays,
//             totalWorkingDays: dynamicWorkingDays,
//             totalDaysInMonth,
//             perDaySalary: perDaySalary.toFixed(2),
//             basePay: basePay.toFixed(2)
//         }, res, 200);

//     } catch (error) {
//         console.error("Attendance calculation error:", error);
//         return Helper.response(false, "Internal Server Error", [], res, 500);
//     }
// };

// exports.calculateAttendance = async (req, res) => {
//   let { employeeId, month, year } = req.body;
//   const tenantId = req.users && req.users.tenantId;
//   let leavebalance;
//   let data = [];
//   if (!tenantId || !employeeId) {
//     return Helper.response(
//       false,
//       "TenantId and employeeId required",
//       [],
//       res,
//       400
//     );
//   }

//   try {
//     const empData = await empPersonal.findAll({
//       where: {
//         id: {
//           [Op.in]: employeeId,
//         },
//       },
//       attributes: ["id", "shift_id"],
//       raw: true,
//     });
//     if (!empData || empData.length == 0) {
//       return Helper.response(false, "Employee not found", [], res, 400);
//     }

//     const checkshift = await Shift.findAll({
//       where: {
//         tenantId,
//         shift: {
//           [Op.ne]: empData.map((i) => i.shift_id).filter((s) => s != null)[0],
//         },
//       },
//     });
//     if (!checkshift) {
//       return Helper.response(false, "Create Shift First", [], res, 400);
//     }
//     // Attendance setting
//     const deduction = await attendanceSetting.findOne({ where: { tenantId } });
//     const GRACE_MINUTES = deduction.graceMinutes;
//     const HALF_DAY_THRESHOLD = deduction.halfdayToAbsentMin; // hours
//     const HALF_DAY_CUTOFF_MINUTES = deduction.halfDayThreshold; // minutes
//     const lateAllowanceMin = deduction.lateAllowanceMin;

//     const employees = await bill.findAll({
//       where: {
//         employeeId: { [Op.in]: employeeId },
//         tenantId,
//         month,
//         year,
//       },
//       raw: true,
//       attributes: ["employeeId"],
//     });

//     employeeId = employeeId.filter((item) => {
//       return !employees.some((emp) => emp.employeeId == item);
//     });

//     for (let i = 0; i < employeeId.length; i++) {
//       // Dates
//       const startDate = moment(
//         `${year}-${String(month).padStart(2, "0")}-01`,
//         "YYYY-MM-DD"
//       ).startOf("month");
//       const endDate = moment(startDate).endOf("month");
//       const CtcValue = await Basic.findOne({
//         where: {
//           tenantId,
//           employeeId: employeeId[i],
//           dependent: "CTC",
//           status: "active",
//           startDate: {
//             [Op.lte]: startDate,
//           },
//         },
//       });

//       if (!CtcValue) {
//         continue;
//         //  Helper.response(
//         //   false,
//         //   "Add Salary Component First",
//         //   [],
//         //   res,
//         //   400
//         // );
//       }
//       const PersonalInfo = await empPersonal.findOne({
//         where: {
//           id: employeeId[i],
//         },
//       });
//       const totalCTC = CtcValue?.amount;

//       const totalDaysInMonth = endDate.date();
//       const perMonthSalary = totalCTC / 12;
//       const perDaySalary = perMonthSalary / totalDaysInMonth;

//       console.clear();
//       // Approved Leaves Map
//       let leaveRecords = await leave_application.findAll({
//         where: {
//           employeeId: employeeId[i],
//           status: "approved",
//           [Op.or]: [
//             {
//               fromDate: {
//                 [Op.between]: [
//                   startDate.format("YYYY-MM-DD"),
//                   endDate.format("YYYY-MM-DD"),
//                 ],
//               },
//             },
//             {
//               toDate: {
//                 [Op.between]: [
//                   startDate.format("YYYY-MM-DD"),
//                   endDate.format("YYYY-MM-DD"),
//                 ],
//               },
//             },
//             {
//               fromDate: { [Op.lte]: startDate.format("YYYY-MM-DD") },
//               toDate: { [Op.gte]: endDate.format("YYYY-MM-DD") },
//             },
//           ],
//         },
//         raw: true,
//       });
//       leavebalance = await leave_balance.findAll({
//         where: {
//           employeeId: employeeId[i],
//           tenantId,
//           year,
//         },
//         raw: true,
//       });

//       // Collect all holidays for tenant
//       const holidayList = await holiday.findAll({
//         where: {
//           tenantId,
//           date: {
//             [Op.between]: [
//               startDate.format("YYYY-MM-DD"),
//               endDate.format("YYYY-MM-DD"),
//             ],
//           },
//         },
//         raw: true,
//       });
//       const holidays = holidayList.map((h) => h.date);

//       // Apply sandwich rule
//       let applysandwitchleave = Helper.applySandwichRule(
//         leaveRecords,
//         holidays,
//         startDate,
//         endDate
//       );
//       const leaveDateMap1 = {};
//       for (const leave of applysandwitchleave) {
//         const leaveStart = moment(leave.fromDate);
//         const leaveEnd = moment(leave.toDate);
//         for (let d = moment(leaveStart); d <= leaveEnd; d.add(1, "days")) {
//           const dateKey = d.format("YYYY-MM-DD");
//           leaveDateMap1[dateKey] = leave.duration_type || "full"; // full, first_half, second_half
//         }
//       }

//       leaveRecords = Helper.adjustLeaveRecords(
//         leavebalance,
//         applysandwitchleave
//       );
//       const leaveDateMap = {};
//       for (const leave of leaveRecords) {
//         const leaveStart = moment(leave.fromDate);
//         const leaveEnd = moment(leave.toDate);
//         for (let d = moment(leaveStart); d <= leaveEnd; d.add(1, "days")) {
//           const dateKey = d.format("YYYY-MM-DD");
//           // leaveDateMap[dateKey] = leave.duration_type || "full"; // full, first_half, second_half
//           leaveDateMap[dateKey] = {
//             duration_type: leave.duration_type || "full", // full, first_half, second_half
//             leavestatus: leave.leavestatus,
//           };
//         }
//       }

//       // Collect working days with shifts
//       const workingDays = [];
//       let dynamicWorkingDays = 0;

//       for (let d = moment(startDate); d <= endDate; d.add(1, "days")) {
//         const dayName = d.format("dddd");
//         const shift = await Shift.findOne({
//           where: {
//             day_of_week: dayName,
//             status: "active",
//             shift: PersonalInfo?.shift_id,
//             tenantId,
//           },
//           raw: true,
//         });

//         workingDays.push({ date: d.clone(), shift });
//         dynamicWorkingDays++;
//       }

//       let fullDays = 0;
//       let halfDays = 0;
//       let lateDays = 0;
//       let graceLateCount = 0;
//       let absentDays = 0;

//       for (let entry of workingDays) {
//         const date = entry.date;
//         const shift = entry.shift;
//         const dayStr = date.format("YYYY-MM-DD");

//         const startOfDayUTC = `${dayStr} 00:00:00`;
//         const endOfDayUTC = `${dayStr} 23:59:59`;

//         if (!shift || shift.is_week_off) {
//           fullDays++;
//           continue;
//         }
//         const getMonthlyAttendance = await attendance.findAll({
//           where: {
//             employeeId: employeeId[i],
//             tenantId,
//             month,
//             year,
//           },
//           raw: true,
//         });
//         if (getMonthlyAttendance && getMonthlyAttendance.length > 0) {
//           if (!shift || shift.is_week_off) {
//             fullDays++;
//             continue;
//           }
//         }
//         // else if(getMonthlyAttendance.length == 0)
//         //   {
//         //         absentDays++;
//         //     continue;
//         // }

//         const attendances = await attendance.findOne({
//           where: {
//             employeeId: employeeId[i],
//             check_in_time: {
//               [Op.between]: [startOfDayUTC, endOfDayUTC],
//             },
//           },
//           raw: true,
//         });
//         // console.log(attendances, "attendance data");
//         // console.log(startOfDayUTC, endOfDayUTC);
//         if (
//           !attendances ||
//           !attendances.check_in_time ||
//           !attendances.check_out_time
//         ) {
//           const leaveType = leaveDateMap[dayStr];
//           const holidaydata = await holiday.findOne({
//             where: {
//               tenantId,
//               date: dayStr,
//             },
//             raw: true,
//           });

//           if (
//             leaveType?.duration_type == "full" &&
//             leaveType?.leavestatus == "unpaid"
//           ) {
//             // fullDays++;
//             absentDays++;
//           } else if (
//             leaveType?.duration_type === "first_half" ||
//             leaveType?.duration_type === "second_half"
//           ) {
//             halfDays++;
//           }
//           //  else if (
//           //   getMonthlyAttendance &&
//           //   getMonthlyAttendance.length > 0
//           // ) {

//           //   fullDays++;
//           // }
//           else if (holidaydata) {
//             fullDays++;
//           } else if (leaveType?.duration_type === "half_full") {
//             halfDays++;
//           } else if (leaveType?.leavestatus == "approved") {
//             fullDays++;
//           } else {
//             absentDays++;
//           }
//           continue;
//         }

//         const shiftStart = moment(
//           `${dayStr} ${shift.startTime}`,
//           "YYYY-MM-DD HH:mm:ss"
//         );
//         const checkIn = moment(attendances.check_in_time);
//         const checkOut = moment(attendances.check_out_time);

//         const workedHours = moment.duration(checkOut.diff(checkIn)).asHours();
//         const graceTime = shiftStart.clone().add(GRACE_MINUTES, "minutes");
//         const halfDayTime = shiftStart
//           .clone()
//           .add(HALF_DAY_CUTOFF_MINUTES, "minutes");

//         if (workedHours < HALF_DAY_THRESHOLD) {
//           absentDays++;
//           continue;
//         }

//         if (checkIn.isAfter(halfDayTime)) {
//           halfDays++;
//         } else if (checkIn.isAfter(graceTime)) {
//           lateDays++;
//           if (graceLateCount < lateAllowanceMin) {
//             graceLateCount++;
//             fullDays++;
//           } else {
//             halfDays++;
//           }
//         } else {
//           // if (workedHours < parseFloat(shift.workingHours)) {
//           //   halfDays++;
//           // } else {
//           //   fullDays++;
//           // }
//           fullDays++;
//           //console.log("Full day for", halfDays,"Worked Hours:", workedHours,"Working Hours:",shift.workingHours);
//         }
//       }

//       const totalLeaveDays = Object.values(leaveDateMap1).reduce(
//         (acc, type) => {
//           return acc + (type == "full" ? 1 : 0.5);
//         },
//         0
//       );

//       const bonusallowanceamount = await allowance.findOne({
//         where: {
//           employeeId: employeeId[i],
//           status: "active",
//           type: "is_special",
//           [Op.and]: [
//             { startDate: { [Op.lte]: endDate } }, // record starts before your range ends
//             {
//               [Op.or]: [
//                 { endDate: { [Op.gte]: startDate } }, // record ends after your range starts
//                 { endDate: null }, // OR no endDate (open-ended)
//               ],
//             },
//           ],
//         },
//         raw: true,
//         attributes: [[fn("SUM", col("finalAmount")), "totalBonus"]],
//       });
//       const bonusdedamount = await deductionS.findOne({
//         where: {
//           employeeId: employeeId[i],
//           status: "active",
//           type: "is_special",
//           [Op.and]: [
//             { startDate: { [Op.lte]: endDate } }, // record starts before your range ends
//             {
//               [Op.or]: [
//                 { endDate: { [Op.gte]: startDate } }, // record ends after your range starts
//                 { endDate: null }, // OR no endDate (open-ended)
//               ],
//             },
//           ],
//         },
//         raw: true,
//         attributes: [[fn("SUM", col("finalAmount")), "totalBonus"]],
//       });
//       let bonusamount =
//         Number(bonusallowanceamount?.totalBonus) +
//         Number(bonusdedamount?.totalBonus);
//       let basePay = (
//         fullDays * perDaySalary +
//         halfDays * perDaySalary * 0.5
//       ).toFixed(2);
//       const allowedLeave = leavebalance.reduce((acc, remainingLeaves) => {
//         return acc + Number(remainingLeaves.remainingLeaves);
//       }, 0);

//       fullDays = fullDays + halfDays * 0.5;
//       const TotalSalary = totalDaysInMonth * perDaySalary;
//       data.push({
//         employeeId: employeeId[i],
//         employeeName: `${PersonalInfo?.firstName} ${PersonalInfo?.lastName}`,
//         empCode: PersonalInfo?.empCode,
//         month,
//         year,
//         fullDays,
//         halfDays,
//         lateDays,
//         graceLateUsed: graceLateCount,
//         absentDays,
//         allowedLeave,
//         bonusamount,
//         totalWorkingDays: dynamicWorkingDays,
//         TotalSalary: TotalSalary.toFixed(2),
//         totalDaysInMonth,
//         perDaySalary: perDaySalary.toFixed(2),
//         totalLeaveDays,
//         basePay: Number(basePay) + bonusamount,
//         totalDeduction: (perMonthSalary.toFixed(2) - Number(basePay)).toFixed(
//           2
//         ),
//       });
//     }
//     if (data.length == 0) {
//       return Helper.response(
//         false,
//         "Salary already generated for all selected employees",
//         [],
//         res,
//         400
//       );
//     }
//     return Helper.response(true, "Record Found Successfully!", data, res, 200);
//   } catch (error) {
//     console.error("Attendance calculation error:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

// exports.calculateAttendance = async (req, res) => {
//   let { employeeId, month, year, isPenaltyEnabled, penaltyType, penaltyValue } = req.body;
//   const tenantId = req.users && req.users.tenantId;
//   const branchId = req.users && req.users.branchId;

//   if (!branchId || branchId == "null") {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }

//   let leavebalance;
//   let data = [];
//   if (!tenantId || !employeeId) {
//     return Helper.response(
//       false,
//       "TenantId and employeeId required",
//       [],
//       res,
//       400,
//     );
//   }

//   try {
//     const empData = await empPersonal.findAll({
//       where: {
//         id: {
//           [Op.in]: employeeId,
//         },
//         branchId,
//       },
//       attributes: ["id", "shift_id", "joiningDate"],
//       raw: true,
//     });
//     if (!empData || empData.length == 0) {
//       return Helper.response(false, "Employee not found", [], res, 400);
//     }

//     const checkshift = await Shift.findAll({
//       where: {
//         tenantId,
//         branchId,
//         shift: {
//           [Op.ne]: empData.map((i) => i.shift_id).filter((s) => s != null)[0],
//         },
//       },
//       raw: true,
//     });
//     if (!checkshift) {
//       return Helper.response(false, "Create Shift First", [], res, 400);
//     }
//     // Attendance setting
//     const deduction = await attendanceSetting.findOne({
//       where: { tenantId, branchId },
//     });
//     const GRACE_MINUTES = deduction.graceMinutes;
//     const HALF_DAY_THRESHOLD = deduction.halfdayToAbsentMin; // hours
//     const HALF_DAY_CUTOFF_MINUTES = deduction.halfDayThreshold; // minutes
//     const lateAllowanceMin = deduction.lateAllowanceMin;

//     const employees = await bill.findAll({
//       where: {
//         employeeId: { [Op.in]: employeeId },
//         tenantId,
//         branchId,
//         month,
//         year,
//       },
//       raw: true,
//       attributes: ["employeeId"],
//     });

//     employeeId = employeeId.filter((item) => {
//       return !employees.some((emp) => emp.employeeId == item);
//     });
//     const attendanceEmployees = await attendance.findAll({
//       where: {
//         employeeId: { [Op.in]: employeeId },
//         month,
//         branchId,
//         year,
//         tenantId,
//       },
//       attributes: ["employeeId"],
//       raw: true,
//     });

//     const employeesWithAttendance = attendanceEmployees.map(
//       (emp) => emp.employeeId,
//     );

//     employeeId = employeeId.filter((id) =>
//       employeesWithAttendance.includes(id),
//     );

//     if (employeeId.length == 0) {
//       return Helper.response(
//         false,
//         "No attendance found for the selected month/year. Salary not generated.",
//         {},
//         res,
//         200,
//       );
//     }

//     // console.log("Proceeding salary generation for:", employeeId);
//     let absentdaysArr = [];
//     for (let i = 0; i < employeeId.length; i++) {
//       absentdaysArr = [];
//       let startDate = moment(
//         `${year}-${String(month).padStart(2, "0")}-01`,
//         "YYYY-MM-DD",
//       ).startOf("month");
//       let endDate = moment(startDate).endOf("month");
//       const employee = await empPersonal.findOne({
//         where: { id: employeeId[i], tenantId },
//         attributes: ["joiningDate", "exitDate"],
//         raw: true,
//       });
//       let newEnddate;
//       // Adjust end date based on exit date
//       if (employee?.exitDate) {
//         const exitMoment = moment(employee.exitDate);
//         // If exit is before month end, end at exit date
//         if (exitMoment.isBefore(endDate)) {
//           newEnddate = exitMoment.clone();
//         }
//       }

//       // Check if employee was active at all during this month
//       // if (startDate.isAfter(endDate)) {
//       //   console.log(`Skipping ${employeeId[i]} — not active in ${month}/${year}`);
//       //   continue;
//       // }

//       let effectiveStartDate = moment(startDate); // keep as Moment

//       if (employee && employee.joiningDate) {
//         const joiningMoment = moment(employee.joiningDate);

//         const sameMonth =
//           joiningMoment.month() == effectiveStartDate.month() &&
//           joiningMoment.year() == effectiveStartDate.year();

//         if (sameMonth && joiningMoment.isAfter(effectiveStartDate)) {
//           effectiveStartDate = joiningMoment.clone(); // keep as Moment
//           startDate = effectiveStartDate;
//         }
//       }
//       const CtcValue = await Basic.findOne({
//         where: {
//           tenantId,
//           branchId,
//           employeeId: employeeId[i],
//           dependent: "CTC",
//           status: "active",
//           startDate: {
//             [Op.lte]: effectiveStartDate,
//           },
//         },
//       });
//       if (!CtcValue) {
//         continue;
//         //  Helper.response(
//         //   false,
//         //   "Add Salary Component First",
//         //   [],
//         //   res,
//         //   400
//         // );
//       }
//       const PersonalInfo = await empPersonal.findOne({
//         where: {
//           id: employeeId[i],
//           branchId,
//         },
//       });
//       const empTypeData = await EmploymentType.findOne({
//         where: {
//           id: PersonalInfo?.empType,
//           status: "active",
//         },
//         raw: true,
//       });

//        const designationData=await Designation.findOne({
//           where:{
//             id:PersonalInfo?.designationId
//           },
//           raw:true
//         })

//       // Apply employment type rule on CTC
//       let totalCTC = CtcValue?.amount;

//       if (empTypeData?.duration_type == "half_paid") {
//         totalCTC = totalCTC / 2;
//       }
//       // const totalCTC = CtcValue?.amount;

//       const totalDaysInMonth = endDate.date();
//       const perMonthSalary = totalCTC / 12;
//       const perDaySalary = perMonthSalary / totalDaysInMonth;

//       // console.clear();
//       // Applied leaves are considered for sandwich detection; only approved
//       // leave is later treated as paid leave after balance adjustment.
//       let leaveRecords = await leave_application.findAll({
//         where: {
//           employeeId: employeeId[i],
//           branchId,
//           status: { [Op.in]: ["pending", "recommended", "approved"] },
//           [Op.or]: [
//             {
//               fromDate: {
//                 [Op.between]: [
//                   startDate.format("YYYY-MM-DD"),
//                   endDate.format("YYYY-MM-DD"),
//                 ],
//               },
//             },
//             {
//               toDate: {
//                 [Op.between]: [
//                   startDate.format("YYYY-MM-DD"),
//                   endDate.format("YYYY-MM-DD"),
//                 ],
//               },
//             },
//             {
//               fromDate: { [Op.lte]: startDate.format("YYYY-MM-DD") },
//               toDate: { [Op.gte]: endDate.format("YYYY-MM-DD") },
//             },
//           ],
//         },
//         raw: true,
//       });
//       const leaveTypeIds = [...new Set(leaveRecords.map((item) => item.leaveTypeId).filter(Boolean))];
//       const leaveTypeList = leaveTypeIds.length
//         ? await leaveMaster.findAll({
//             where: {
//               id: { [Op.in]: leaveTypeIds },
//               branchId,
//             },
//             attributes: ["id", "leaveName", "leaveCode"],
//             raw: true,
//           })
//         : [];
//       const leaveTypeMap = Object.fromEntries(
//         leaveTypeList.map((item) => [item.id, item]),
//       );
//       leaveRecords = leaveRecords.map((item) => {
//         const leaveTypeInfo = leaveTypeMap[item.leaveTypeId] || {};
//         const leaveName = String(leaveTypeInfo.leaveName || "").trim().toLowerCase();
//         const leaveCode = String(leaveTypeInfo.leaveCode || "").trim().toLowerCase();
//         const normalizedLeaveName = leaveName.replace(/\s+/g, " ");
//         return {
//           ...item,
//           leave_name: leaveTypeInfo.leaveName || null,
//           leave_code: leaveTypeInfo.leaveCode || null,
//           isRestrictedHolidayLeave:
//             normalizedLeaveName.includes("restricted") || leaveCode.startsWith("rh"),
//         };
//       });
//       leavebalance = await leave_balance.findAll({
//         where: {
//           employeeId: employeeId[i],
//           branchId,
//           tenantId,
//           year,
//           month,
//         },
//         raw: true,
//       });
//       leavebalance = await Promise.all(
//         leavebalance.map(async (item) => {
//           const leaveName = await leaveMaster.findOne({
//             where: {
//               id: item?.leaveTypeId,
//               branchId,
//             },
//           });
//           return {
//             ...item,
//             leave_name: leaveName?.leaveName,
//           };
//         }),
//       );

//       // Collect all holidays for tenant
//       const holidayList = await holiday.findAll({
//         where: {
//           tenantId,
//           branchId,
//           date: {
//             [Op.between]: [
//               startDate.format("YYYY-MM-DD"),
//               endDate.format("YYYY-MM-DD"),
//             ],
//           },
//         },
//         raw: true,
//       });
//       const holidayTypeIds = [...new Set(holidayList.map((item) => item.holiday_type).filter(Boolean))];
//       const holidayTypeList = holidayTypeIds.length
//         ? await HolidayType.findAll({
//             where: {
//               id: { [Op.in]: holidayTypeIds },
//               tenantId,
//               branchId,
//               status: "active",
//             },
//             attributes: ["id", "name"],
//             raw: true,
//           })
//         : [];
//       const holidayTypeMap = Object.fromEntries(
//         holidayTypeList.map((item) => [item.id, item.name]),
//       );
//       const holidayMap = Object.fromEntries(
//         holidayList.map((item) => {
//           const typeName = String(holidayTypeMap[item.holiday_type] || "").trim().toLowerCase();
//           return [
//             item.date,
//             {
//               ...item,
//               holiday_type_name: holidayTypeMap[item.holiday_type] || null,
//               isRestrictedHoliday: typeName === "restricted holiday",
//             },
//           ];
//         }),
//       );
//       leaveRecords = leaveRecords.map((item) => {
//         if (item.isRestrictedHolidayLeave) {
//           return item;
//         }
//         const fromDate = item.fromDate;
//         const toDate = item.toDate || item.fromDate;
//         const isSingleDayRestrictedHoliday =
//           fromDate &&
//           toDate &&
//           fromDate === toDate &&
//           holidayMap[fromDate]?.isRestrictedHoliday;
//         return {
//           ...item,
//           isRestrictedHolidayLeave: !!isSingleDayRestrictedHoliday,
//         };
//       });
//       const holidays = holidayList
//         .filter((item) => !holidayMap[item.date]?.isRestrictedHoliday)
//         .map((item) => item.date);

//       const shiftWeekOffDates = [];
//       for (let d = moment(startDate); d.isSameOrBefore(endDate); d.add(1, "days")) {

//         console.log(d.format("dddd"));
        
//         const shift = await Shift.findOne({
//           where: {
//             day_of_week: d.format("dddd"),
//             branchId,
//             // status: "active",
//             shift: PersonalInfo?.shift_id,
//             tenantId,
//           },
//           raw: true,
//         });
//         if (shift?.is_week_off) {
//           shiftWeekOffDates.push(d.format("YYYY-MM-DD"));
//         }
//       }
//       const sandwichNonWorkingDays = [...new Set([...holidays, ...shiftWeekOffDates])];

//       // Apply sandwich rule
//       let applysandwitchleave = Helper.applySandwichRule(
//         leaveRecords.filter((item) => !item.isRestrictedHolidayLeave),
//         sandwichNonWorkingDays,
//         startDate,
//         endDate,
//       );
//       applysandwitchleave = [
//         ...applysandwitchleave,
//         ...leaveRecords
//           .filter((item) => item.isRestrictedHolidayLeave)
//           .map((item) => ({
//             ...item,
//             leavestatus: item.status === "approved" ? "approved" : "unpaid",
//           })),
//       ];
//       const leaveDateMap1 = {};
//       for (const leave of applysandwitchleave) {
//         const leaveStart = moment(leave.fromDate);

//         // Handle case when toDate is null → treat as single-day leave
//         const leaveEnd = leave.toDate
//           ? moment(leave.toDate)
//           : moment(leave.fromDate);

//         for (
//           let d = moment(leaveStart);
//           d.isSameOrBefore(leaveEnd);
//           d.add(1, "days")
//         ) {
//           const dateKey = d.format("YYYY-MM-DD");
//           leaveDateMap1[dateKey] = leave.duration_type || "full"; // full, first_half, second_half
//         }
//       }

//       // Adjust leave records
//       const nonRestrictedLeaves = applysandwitchleave.filter(
//         (item) => !item.isRestrictedHolidayLeave,
//       );
//       const restrictedHolidayLeaves = applysandwitchleave
//         .filter((item) => item.isRestrictedHolidayLeave)
//         .map((item) => ({
//           ...item,
//           leavestatus: item.status === "approved" ? "approved" : "unpaid",
//         }));

//       // Comp-off leaves use comp_off balance, not regular leave_balance
//       const compOffLeaveIds = nonRestrictedLeaves
//         .filter((r) => r.compOffId)
//         .map((r) => r.compOffId);
//       const compOffRecords = compOffLeaveIds.length
//         ? await comp_off.findAll({
//             where: { id: { [Op.in]: compOffLeaveIds } },
//             raw: true,
//           })
//         : [];
//       const compOffMap = Object.fromEntries(
//         compOffRecords.map((r) => [r.id, r]),
//       );
//       const compOffLeaves = nonRestrictedLeaves
//         .filter((r) => r.compOffId)
//         .map((r) => {
//           const compOffRecord = compOffMap[r.compOffId];
//           const isValid =
//             compOffRecord &&
//             (compOffRecord.status === "used" ||
//               compOffRecord.status === "active");
//           return {
//             ...r,
//             leavestatus:
//               r.status === "approved" && isValid ? "approved" : "unpaid",
//             isCompOff: true,
//           };
//         });
//       const normalLeaves = nonRestrictedLeaves.filter((r) => !r.compOffId);

//       leaveRecords = [
//         ...Helper.adjustLeaveRecords(leavebalance, normalLeaves),
//         ...compOffLeaves,
//         ...restrictedHolidayLeaves,
//       ];

//       const leaveDateMap = {};
//       for (const leave of leaveRecords) {
//         const leaveStart = moment(leave.fromDate);

//         // Handle null toDate safely again
//         const leaveEnd = leave.toDate
//           ? moment(leave.toDate)
//           : moment(leave.fromDate);

//         for (
//           let d = moment(leaveStart);
//           d.isSameOrBefore(leaveEnd);
//           d.add(1, "days")
//         ) {
//           const dateKey = d.format("YYYY-MM-DD");
//           leaveDateMap[dateKey] = {
//             duration_type: leave.duration_type || "full", // full, first_half, second_half
//             leavestatus: leave.leavestatus,
//             isRestrictedHolidayLeave: !!leave.isRestrictedHolidayLeave,
//             isSandwich: !!leave.isSandwich,
//             isCompOff: !!leave.isCompOff,
//           };
//         }
//       }

//       // Collect working days with shifts
//       const workingDays = [];
//       let dynamicWorkingDays = 0;

//       for (let d = moment(startDate); d <= endDate; d.add(1, "days")) {
//         const dayName = d.format("dddd");
//         const shift = await Shift.findOne({
//           where: {
//             day_of_week: dayName,
//             branchId,
//             status: "active",
//             shift: PersonalInfo?.shift_id,
//             tenantId,
//           },
//           raw: true,
//         });

//         workingDays.push({ date: d.clone(), shift });
//         dynamicWorkingDays++;
//       }

//       let fullDays = 0;
//       let halfDays = 0;
//       let lateDays = 0;
//       let graceLateCount = 0;
//       let absentDays = 0;

//       for (let entry of workingDays) {
//         const date = entry.date;
//         const shift = entry.shift;
//         const dayStr = date.format("YYYY-MM-DD");

//         const startOfDayUTC = `${dayStr} 00:00:00`;
//         const endOfDayUTC = `${dayStr} 23:59:59`;
//         if (new Date(newEnddate) < new Date(date)) {
//           absentdaysArr.push({
//             date: dayStr,
//             reason: "Left Employee",
//           });
//           absentDays++;
//           continue;
//         }
//         if (!shift || shift.is_week_off) {
//           const sandwichLeave = leaveDateMap[dayStr];
//           if (sandwichLeave?.isSandwich && sandwichLeave?.leavestatus === "unpaid") {
//             absentdaysArr.push({ date: dayStr, reason: "Sandwich leave unpaid" });
//             absentDays++;
//           } else {
//             fullDays++;
//           }
//           continue;
//         }
//         const getMonthlyAttendance = await attendance.findAll({
//           where: {
//             employeeId: employeeId[i],
//             tenantId,
//             branchId,
//             month,
//             year,
//           },
//           raw: true,
//         });
//         if (getMonthlyAttendance && getMonthlyAttendance.length > 0) {
//           if (!shift || shift.is_week_off) {
//             fullDays++;
//             continue;
//           }
//         }
//         // else if(getMonthlyAttendance.length == 0)
//         //   {
//         //         absentDays++;
//         //     continue;
//         // }
        
       

//         const attendances = await attendance.findOne({
//           where: {
//             employeeId: employeeId[i],
//             branchId,
//             check_in_time: {
//               [Op.between]: [startOfDayUTC, endOfDayUTC],
//             },
//           },
//           raw: true,
//         });
//         // console.log(attendances,"attendance data")
//         // console.log(startOfDayUTC,endOfDayUTC)
//         if (
//           !attendances ||
//           !attendances.check_in_time ||
//           !attendances.check_out_time
//         ) {
//           const leaveType = leaveDateMap[dayStr];
//           const holidaydata = holidayMap[dayStr];

//           // if(holidaydata){
//           //   fullDays++
//           // }

//           // else
//           if (
//             holidaydata?.isRestrictedHoliday &&
//             leaveType?.isRestrictedHolidayLeave &&
//             leaveType?.leavestatus == "approved"
//           ) {
//             fullDays++;
//           } else if (leaveType?.leavestatus == "approved") {
//             if (
//               leaveType?.duration_type == "first_half" ||
//               leaveType?.duration_type == "second_half"
//             ) {
//               halfDays++;
//             } else {
//               fullDays++;
//             }
//           } else if (
//             leaveType?.duration_type == "full" &&
//             leaveType?.leavestatus == "unpaid"
//           ) {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "Leave Not Available",
//             });
//             absentDays++;
//           } else if (
//             leaveType?.duration_type == "first_half" ||
//             leaveType?.duration_type == "second_half"
//           ) {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "halfDays applied",
//             });
//             halfDays++;
//           }
//           //  else if (
//           //   getMonthlyAttendance &&
//           //   getMonthlyAttendance.length > 0
//           // ) {

//           //   fullDays++;
//           // }
//           else if (holidaydata && !holidaydata.isRestrictedHoliday) {
//             fullDays++;
//           } else if (leaveType?.duration_type == "half_full") {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "halfDays applied",
//             });
//             halfDays++;
//           } else if (leaveType?.leavestatus == "approved") {
//             fullDays++;
//           } else {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "Attendance and Leave not available",
//             });
//             // console.log("absentdayasss");
//             absentDays++;
//           }
//           continue;
//         }

//         // const shiftStart = moment(
//         //   `${dayStr} ${shift.startTime}`,
//         //   "YYYY-MM-DD HH:mm:ss"
//         // );
//         const shiftStart = moment(
//           `${dayStr} ${shift.startTime}`,
//           "YYYY-MM-DD HH:mm:ss",
//         )
//           .seconds(0)
//           .milliseconds(0);

//         const checkIn = moment(attendances.check_in_time)
//           .seconds(0)
//           .milliseconds(0);
//         // const checkIn = moment(attendances.check_in_time);
//         const checkOut = moment(attendances.check_out_time);

//         const workedHours = moment.duration(checkOut.diff(checkIn)).asHours();
//         const graceTime = shiftStart.clone().add(GRACE_MINUTES, "minutes");
//         const halfDayTime = shiftStart
//           .clone()
//           .add(HALF_DAY_CUTOFF_MINUTES, "minutes");

//         if (workedHours < HALF_DAY_THRESHOLD) {
//           absentdaysArr.push({
//             date: dayStr,
//             reason: "Late Attendance",
//           });
//           absentDays++;
//           continue;
//         }
//         const leaveType = leaveDateMap[dayStr];

//         if (checkIn.isAfter(halfDayTime)) {
//           if (leaveType && leaveType.leavestatus == "approved") {
//             fullDays++;
//           } else {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "late Attendance halfDays",
//             });
//             halfDays++;
//           }
//           // halfDays++;
//         } else if (checkIn.isAfter(graceTime)) {
//           lateDays++;
//           if (graceLateCount < lateAllowanceMin) {
//             graceLateCount++;
//             fullDays++;
//           } else {
//             if (leaveType && leaveType.leavestatus == "approved") {
//               fullDays++;
//             } else {
//               absentdaysArr.push({
//                 date: dayStr,
//                 reason: "late attendance halfDays",
//               });
//               halfDays++;
//             }
//             // halfDays++;
//           }
//         } else {
//           // if (workedHours < parseFloat(shift.workingHours)) {
//           //   halfDays++;
//           // } else {
//           //   fullDays++;
//           // }
//           fullDays++;
//           //console.log("Full day for", halfDays,"Worked Hours:", workedHours,"Working Hours:",shift.workingHours);
//         }
//       }

//       const totalLeaveDays = Object.values(leaveDateMap1).reduce(
//         (acc, type) => {
//           return acc + (type == "full" ? 1 : 0.5);
//         },
//         0,
//       );

//       const bonusallowanceamount = await allowance.findOne({
//         where: {
//           employeeId: employeeId[i],
//           branchId,
//           status: "active",
//           type: "is_special",
//           [Op.and]: [
//             { startDate: { [Op.lte]: endDate } }, // record starts before your range ends
//             {
//               [Op.or]: [
//                 { endDate: { [Op.gte]: startDate } }, // record ends after your range starts
//                 { endDate: null }, // OR no endDate (open-ended)
//               ],
//             },
//           ],
//         },
//         raw: true,
//         attributes: [[fn("SUM", col("finalAmount")), "totalBonus"]],
//       });
//       const bonusdedamount = await deductionS.findOne({
//         where: {
//           employeeId: employeeId[i],
//           branchId,
//           status: "active",
//           type: "is_special",
//           [Op.and]: [
//             { startDate: { [Op.lte]: endDate } }, // record starts before your range ends
//             {
//               [Op.or]: [
//                 { endDate: { [Op.gte]: startDate } }, // record ends after your range starts
//                 { endDate: null }, // OR no endDate (open-ended)
//               ],
//             },
//           ],
//         },
//         raw: true,
//         attributes: [[fn("SUM", col("finalAmount")), "totalBonus"]],
//       });
//       let bonusamount =
//         Number(bonusallowanceamount?.totalBonus) +
//         Number(bonusdedamount?.totalBonus);

//       const allowedLeave = leavebalance.reduce((acc, remainingLeaves) => {
//         return acc + Number(remainingLeaves.remainingLeaves);
//       }, 0);

//       // let basePay = (
//       //   fullDays * perDaySalary +
//       //   halfDays * perDaySalary * 0.5
//       // ).toFixed(2);
//       let basePay = fullDays * perDaySalary + halfDays * perDaySalary * 0.5;
//       basePay = Math.round(basePay);
//       fullDays = fullDays + halfDays * 0.5;

//       const TotalSalary = totalDaysInMonth * perDaySalary;

//       // Penalty calculation
//       let penaltyAmount = 0;
//       if (isPenaltyEnabled) {
//         if (penaltyType === "percentage") {
//           // penaltyValue = number of days to deduct
//           penaltyAmount = Math.round(Number(penaltyValue || 0) * perDaySalary);
//         } else if (penaltyType === "amount") {
//           penaltyAmount = Math.round(Number(penaltyValue || 0));
//         }
//       }

//       const shiftName = await Shift.findOne({
//         where: {
//           shift: PersonalInfo?.shift_id,
//         },
//         raw: true,
//       });

//       data.push({
//         employeeId: employeeId[i],
//         employeeName: `${PersonalInfo?.firstName} ${PersonalInfo?.lastName}`,
//         empCode: PersonalInfo?.empCode,
//         month,
//         year,
//         fullDays,
//         halfDays,
//         lateDays,
//         graceLateUsed: graceLateCount,
//         absentDays,
//         absentdaysArr,
//         allowedLeave,
//         bonusamount,
//         leavebalance,
//         empType: empTypeData?.duration_type,
//         totalWorkingDays: dynamicWorkingDays,
//         TotalSalary: Math.round(TotalSalary),
//         totalDaysInMonth,
//         perDaySalary: Math.round(perDaySalary),
//         totalLeaveDays,
//         applysandwitchleave,
//         penaltyAmount,
//         basePay: Math.max(0, basePay + bonusamount - penaltyAmount),
//         totalDeduction: Math.round(perMonthSalary - basePay) + penaltyAmount,
//         shift_id: shiftName?.id,
//         shift_name: shiftName?.shift,
//         designation_name: designationData?.name,
//       });
//     }
//     if (data.length == 0) {
//       return Helper.response(
//         false,
//         "Salary already generated for all selected employees",
//         [],
//         res,
//         400,
//       );
//     }
//     return Helper.response(true, "Record Found Successfully!", data, res, 200);
//   } catch (error) {
//     console.error("Attendance calculation error:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };




exports.calculateSalaryComponent = async (req, res) => {
  try {
    const {
      employeeId,
      fullDays,
      totalDaysInMonth,
      totalWorkingDays,
      employmentDays,
      totalDeduction,
      year,
      month,
      penaltyAmount,
    } = req.body;

    const tenantId = req.users?.tenantId;
    const branchId = req.users?.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    if (!tenantId || !employeeId) {
      return Helper.response(
        false,
        "TenantId and employeeId are required",
        [],
        res,
        400,
      );
    }

    // ============================
    // FETCH EMPLOYEE EMPLOYMENT TYPE
    // ============================
    const empInfo = await empPersonal.findOne({
      where: { id: employeeId, tenantId, branchId },
      raw: true,
    });

    const empTypeId = empInfo?.empType;

    let typeMultiplier = 1;

    if (empTypeId) {
      const empTypeData = await EmploymentType.findOne({
        where: {
          id: empTypeId,
          tenantId,
          branchId,
          status: "active",
        },
        raw: true,
      });

      if (empTypeData?.duration_type === "half_paid") {
        typeMultiplier = 0.5;
      }
    }

    // Mid-month joining / exit: pro-rate by employmentDays (not UI totalWorkingDays)
    const daysInMonth = Number(totalDaysInMonth) || 30;
    const payableDays =
      Number(employmentDays) > 0
        ? Number(employmentDays)
        : Number(totalWorkingDays) > 0 &&
            Number(totalWorkingDays) < daysInMonth
          ? Number(totalWorkingDays)
          : Number(fullDays) > 0
            ? Number(fullDays)
            : daysInMonth;
    const monthFactor = Math.min(1, Math.max(0, payableDays / daysInMonth));

    // ============================
    // HELPER FUNCTION
    // ============================
    const fetchAndTransform = async (Model, payCode) => {
      const records = await Model.findAll({
        where: { tenantId, branchId, employeeId, status: "active" },
        raw: true,
        order: [["createdAt", "desc"]],
      });

      return records.map((item) => {
        const isNormalType =
          item.type !== "is_special" && item.type !== "deduction";

        let payAmount = isNormalType ? item.finalAmount / 12 : item.finalAmount;

        // 👉 APPLY EMPLOYMENT TYPE MULTIPLIER
        payAmount = payAmount * typeMultiplier;

        // Pro-rate regular monthly components for mid-month join/exit
        if (isNormalType) {
          payAmount = payAmount * monthFactor;
        }

        return {
          ...item,
          pay_code: payCode,
          pay_amount: parseFloat(payAmount.toFixed(2)),
          deduct_amount: parseFloat(
            Math.abs(item.finalAmount - payAmount).toFixed(2),
          ),
        };
      });
    };

    const endOfMonth = moment(`${year}-${month}-01`).endOf("month");

    // ============================
    // LEAVE DEDUCTION
    // ============================
    await deductionS.update(
      { status: "inactive" },
      {
        where: {
          tenantId,
          branchId,
          employeeId,
          name: "Leave Deduction",
          status: "active",
        },
      },
    );

    await deductionS.create({
      id: Helper.generateUUID().toString(),
      tenantId,
      employeeId,
      branchId,
      name: "Leave Deduction",
      type: "deduction",
      dependent: null,
      amount: parseFloat(totalDeduction || 0),
      typeValue: null,
      finalAmount: parseFloat(totalDeduction || 0),
      finalCTC: null,
      status: "active",
      startDate: `${year}-${month}-01`,
      endDate: `${year}-${month}-${endOfMonth.date()}`,
    });

    // ============================
    // PENALTY DEDUCTION
    // ============================
    await deductionS.update(
      { status: "inactive" },
      {
        where: {
          tenantId,
          branchId,
          employeeId,
          name: "Penalty",
          status: "active",
        },
      },
    );

    if (penaltyAmount && Number(penaltyAmount) > 0) {
      await deductionS.create({
        id: Helper.generateUUID().toString(),
        tenantId,
        employeeId,
        branchId,
        name: "Penalty",
        type: "deduction",
        dependent: null,
        amount: parseFloat(penaltyAmount),
        typeValue: null,
        finalAmount: parseFloat(penaltyAmount),
        finalCTC: null,
        status: "active",
        startDate: `${year}-${month}-01`,
        endDate: `${year}-${month}-${endOfMonth.date()}`,
      });
    }

    // ============================
    // FETCH COMPONENTS
    // ============================
    const [basicData, allowanceData, deductionData] = await Promise.all([
      fetchAndTransform(Basic, "PAY"),
      fetchAndTransform(allowance, "PAY"),
      fetchAndTransform(deductionS, "DED"),
    ]);

    let salaryComponents = [...basicData, ...allowanceData, ...deductionData];

    salaryComponents = salaryComponents.filter((item) => {
      if (item.type != "is_special") return true;

      const start = new Date(item.startDate);
      const end = new Date(item.endDate);
      const monthStart = new Date(year, month - 1, 1);
      const monthEnd = new Date(year, month, 0);

      return (
        (start <= monthEnd && end >= monthStart) || item.endDate == "all_period"
      );
    });

    return Helper.response(true, "Salary breakup", salaryComponents, res, 200);
  } catch (error) {
    console.error("Salary calculation error:", error);
    return Helper.response(
      false,
      error?.message || "Internal server error",
      [],
      res,
      500,
    );
  }
};

// exports.calculateSalaryComponent = async (req, res) => {
//   try {
//     const {
//       employeeId,
//       fullDays,
//       totalDaysInMonth,
//       totalDeduction,
//       year,
//       month,
//     } = req.body;
//     const tenantId = req.users?.tenantId;
//     const branchId = req.users && req.users.branchId;

//     if (!branchId || branchId=='null') {
//       return Helper.response(false, "branchId is required!", {}, res, 200);
//     }

//     if (!tenantId || !employeeId) {
//       return Helper.response(
//         false,
//         "TenantId and employeeId are required",
//         [],
//         res,
//         400
//       );
//     }

//     // Helper function to fetch and transform salary components
//     const fetchAndTransform = async (Model, payCode) => {
//       const records = await Model.findAll({
//         where: { tenantId,branchId, employeeId, status: "active" },
//         raw: true,
//         order: [["createdAt", "desc"]],
//       });

//       return records.map((item) => {
//         const isNormalType =
//           item.type !== "is_special" && item.type !== "deduction";

//         const payAmount = isNormalType
//           ? (item.finalAmount / 12).toFixed(2)
//           : item.finalAmount;

//         // const payAmount =item.type !== "is_special" || item.type !='deduction'
//         //     ? (item.finalAmount / 12).toFixed(2)
//         //     : item.finalAmount;

//         return {
//           ...item,
//           pay_code: payCode,
//           pay_amount: parseFloat(payAmount),
//           deduct_amount: parseFloat(Math.abs(item.finalAmount - payAmount)),
//         };
//       });
//     };

//     const endOfMonth = moment(`${year}-${month}-01`).endOf("month");

//     // Ensure leave deduction exists in DB

//     let leaveDeduction = {};
//     const existingLeaveDeduction = await deductionS.findOne({
//       where: {
//         tenantId,
//         branchId,
//         employeeId,
//         name: "Leave Deduction",
//         status: "active",
//         endDate: `${year}-${month}-${endOfMonth.date()}`,
//         startDate: `${year}-${month}-01`,
//       },
//     });

//     if (!existingLeaveDeduction) {
//       let uuid = Helper.generateUUID().toString();

//       await deductionS.update(
//         {
//           status: "inactive",

//         },
//         {
//           where: {
//             tenantId,branchId,
//             employeeId,
//             name: "Leave Deduction",
//             status: "active",
//           },
//         }
//       );

//       await deductionS.create({
//         id: uuid,
//         tenantId,
//         employeeId,
//         branchId,
//         name: "Leave Deduction",
//         type: "deduction",
//         dependent: null, //
//         amount: parseFloat(totalDeduction || 0),
//         typeValue: null, //
//         finalAmount: parseFloat(totalDeduction || 0),
//         finalCTC: null,
//         status: "active",
//         startDate: `${year}-${month}-01`,
//         endDate: `${year}-${month}-${endOfMonth.date()}`,
//       });
//       // leaveDeduction = {
//       //   id: uuid,
//       //   tenantId,
//       //   employeeId,
//       //   name: "Leave Deduction",
//       //   type: "is_special",
//       //   dependent: "",
//       //   amount: parseFloat(totalDeduction || 0),
//       //   typeValue: "",
//       //   finalAmount: parseFloat(totalDeduction || 0),
//       //   finalCTC: null,
//       //   status: "active",
//       //   startDate: `${year}-${month}-01`,
//       //   endDate: null,
//       //   pay_code: "DED",
//       //   pay_amount: parseFloat(totalDeduction || 0),
//       // };
//       // deductionData.push(leaveDeduction);
//     } else {
//       let uuid = Helper.generateUUID().toString();
//       await deductionS.update(
//         {
//           status: "inactive",
//         },
//         {
//           where: {
//             tenantId,
//             employeeId,
//             branchId,
//             name: "Leave Deduction",
//             status: "active",
//           },
//         }
//       );
//       await deductionS.create({
//         id: uuid,
//         tenantId,
//         branchId,
//         employeeId,
//         name: "Leave Deduction",
//         type: "deduction",
//         dependent: null, //
//         amount: parseFloat(totalDeduction || 0),
//         typeValue: null, //
//         finalAmount: parseFloat(totalDeduction || 0),
//         finalCTC: null,
//         status: "active",
//         startDate: `${year}-${month}-01`,
//         endDate: `${year}-${month}-${endOfMonth.date()}`,
//       });
//     }
//     // Fetch basic, allowance, and deduction data in parallel
//     const [basicData, allowanceData, deductionData] = await Promise.all([
//       fetchAndTransform(Basic, "PAY"),
//       fetchAndTransform(allowance, "PAY"),
//       fetchAndTransform(deductionS, "DED"),
//     ]);
//     let salaryComponents = [...basicData, ...allowanceData, ...deductionData];
//     salaryComponents = salaryComponents.filter((item) => {
//       if (item.type != "is_special") return true;

//       const start = new Date(item.startDate);
//       const end = new Date(item.endDate);
//       const monthStart = new Date(year, month - 1, 1);
//       const monthEnd = new Date(year, month, 0);

//       const overlaps =
//         (start <= monthEnd && end >= monthStart) ||
//         item.endDate == "all_period";

//       return overlaps; // keep only applicable "is_special"
//     });
//     return Helper.response(true, "Salary breakup", salaryComponents, res, 200);
//   } catch (error) {
//     console.error("Salary calculation error:", error);
//     return Helper.response(
//       false,
//       error?.message || "Internal server error",
//       [],
//       res,
//       500
//     );
//   }
// };

// exports.generateSalary = async (req, res) => {
//   const t = await bill_info.sequelize.transaction();
//   const tenantId = req.users?.tenantId;
//   const createdBy = req.users?.id;

//   try {
//     const employees = req.body;
//     if (!tenantId || !employees || employees.length === 0) {
//       return Helper.response(
//         false,
//         "Required fields are missing",
//         {},
//         res,
//         400
//       );
//     }

//     const skippedEmployees = [];
//     const billRecords = [];
//     const billInfoRecords = [];

//     for (const emp of employees) {
//       if (!emp.employeeId || !emp.components) continue;

//       // Check if salary already exists
//       const existing = await bill.findOne({
//         where: {
//           tenantId,
//           employeeId: emp.employeeId,
//           year: emp.year,
//           month: emp.month,
//         },
//         transaction: t,
//       });

//       if (existing) {
//         skippedEmployees.push({
//           employeeId: emp.employeeId,
//           year: emp.year,
//           month: emp.month,
//           reason: "Salary already generated",
//         });
//         continue;
//       }

//       await leave_balance.update(
//         {
//           usedLeaves: emp?.totalLeaveDays,
//           remainingLeaves:
//             emp?.allowedLeave - emp?.totalLeaveDays < 0
//               ? 0
//               : emp?.allowedLeave - emp?.totalLeaveDays,
//         },
//         {
//           where: { employeeId: emp?.employeeId, tenantId, year: emp?.year },
//           transaction: t,
//         }
//       );

//       // --- Insert into bill (summary)
//       const billData = {
//         tenantId,
//         employeeId: emp.employeeId,
//         year: Number(emp.year),
//         month: Number(emp.month),
//         bill_date: new Date(),
//         net_amount: emp.basePay, // from payload
//         full_days: emp?.fullDays || 0,
//         absent_days: emp?.absentDays || 0,
//         hours_worked: emp?.hoursWorked || null,
//         bill_desc: "Auto-generated salary",
//         status: "active",
//         createdBy,
//       };

//       const billRow = await bill.create(billData, { transaction: t });

//       // --- Insert into bill_info (component breakdown)
//       emp.components.forEach((comp) => {
//         billInfoRecords.push({
//           tenantId,
//           employeeId: emp.employeeId,
//           year: Number(emp.year),
//           month: Number(emp.month),
//           bill_date: new Date(),
//           bill_id: billRow.bill_id, // link bill_info → bill
//           pay_component_id: comp.id,
//           pay_code: comp.pay_code,
//           amount: comp.pay_amount,
//           status: "active",
//           createdBy,
//         });
//       });

//       billRecords.push(billRow);
//     }

//     // Save all bill_info rows
//     if (billInfoRecords.length > 0) {
//       await bill_info.bulkCreate(billInfoRecords, { transaction: t });
//       const LeaveData=await leave_balance.findOne({
//         where:{
//           month,
//           year,
//           employeeId,
//           tenantId
//         }
//       })
//       await leave_balance.create({
//         leavetypeId,
//         employeeId,
//          year,
//         month
//       })
//     }

//     await t.commit();

//     // return Helper.response(true, "Salary generation completed", {
//     //   generatedCount: billRecords.length,
//     //   skippedCount: skippedEmployees.length,
//     //   skippedEmployees,
//     //   generatedSalaries: billRecords,
//     // }, res, 200);

//     if (billRecords.length == 0) {
//       return Helper.response(
//         false,
//         "Salary already generated for all selected employees",
//         {
//           generatedCount: billRecords.length,
//           skippedCount: skippedEmployees.length,
//           skippedEmployees,
//           generatedSalaries: billRecords,
//         },
//         res,
//         200
//       );
//     }
//     return Helper.response(
//       true,
//       "Salary generation completed",
//       {
//         generatedCount: billRecords.length,
//         skippedCount: skippedEmployees.length,
//         skippedEmployees,
//         generatedSalaries: billRecords,
//       },
//       res,
//       200
//     );
//   } catch (error) {
//     await t.rollback();
//     console.error("Error saving salaries:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

// exports.generateSalary = async (req, res) => {
//   const t = await bill_info.sequelize.transaction();
//   const tenantId = req.users?.tenantId;
//   const createdBy = req.users?.id;

//   try {
//     const employees = req.body;
//     if (!tenantId || !employees || employees.length === 0) {
//       return Helper.response(
//         false,
//         "Required fields are missing",
//         {},
//         res,
//         400
//       );
//     }

//     const skippedEmployees = [];
//     const billRecords = [];
//     const billInfoRecords = [];

//     for (const emp of employees) {
//       if (!emp.employeeId || !emp.components) continue;

//       // --- Check if salary already generated ---
//       const existing = await bill.findOne({
//         where: {
//           tenantId,
//           employeeId: emp.employeeId,
//           year: emp.year,
//           month: emp.month,
//         },
//         transaction: t,
//       });

//       if (existing) {
//         skippedEmployees.push({
//           employeeId: emp.employeeId,
//           year: emp.year,
//           month: emp.month,
//           reason: "Salary already generated",
//         });
//         continue;
//       }

//       // --- Update leave balance for current month ---
//       // await leave_balance.update(
//       //   {
//       //     usedLeaves: emp?.totalLeaveDays,
//       //     remainingLeaves:
//       //       emp?.allowedLeave - emp?.totalLeaveDays < 0
//       //         ? 0
//       //         : emp?.allowedLeave - emp?.totalLeaveDays,
//       //   },
//       //   {
//       //     where: { employeeId: emp?.employeeId, tenantId, year: emp?.year },
//       //     transaction: t,
//       //   }
//       // );
//       await leave_balance.update(
//         {
//           usedLeaves: emp?.totalLeaveDays,
//           remainingLeaves: 0,
//         },
//         {
//           where: { employeeId: emp?.employeeId, tenantId, year: emp?.year },
//           transaction: t,
//         }
//       );

//       // --- Create Salary Bill ---
//       const billData = {
//         tenantId,
//         employeeId: emp.employeeId,
//         year: Number(emp.year),
//         month: Number(emp.month),
//         bill_date: new Date(),
//         net_amount: emp.basePay,
//         full_days: emp?.fullDays || 0,
//         absent_days: emp?.absentDays || 0,
//         leave_taken: emp?.totalLeaveDays || 0,
//         allowed_leave: emp?.allowedLeave || 0,
//         half_day: emp?.halfDays || 0,
//         late_attendance: emp?.lateDays || 0,
//         bill_desc: "Auto-generated salary",
//         status: "active",
//         createdBy,
//       };

//       const billRow = await bill.create(billData, { transaction: t });

//       // --- Bill Info ---
//       emp.components.forEach((comp) => {
//         billInfoRecords.push({
//           tenantId,
//           employeeId: emp.employeeId,
//           year: Number(emp.year),
//           month: Number(emp.month),
//           bill_date: new Date(),
//           bill_id: billRow.bill_id,
//           pay_component_id: comp.id,
//           pay_code: comp.pay_code,
//           amount: comp.pay_amount,
//           status: "active",
//           createdBy,
//         });
//       });

//       billRecords.push(billRow);

//       const currentMonth = Number(emp.month);
//       const nextMonth = currentMonth == 12 ? 1 : currentMonth + 1;
//       const nextYear =
//         currentMonth == 12 ? Number(emp.year) + 1 : Number(emp.year);

//       // Check if next month's leave record already exists
//       const existingLeave = await leave_balance.findOne({
//         where: {
//           employeeId: emp.employeeId,
//           tenantId,
//           year: nextYear,
//           month: nextMonth,
//         },
//         transaction: t,
//       });

//       if (!existingLeave) {
//         const leavedata = await leave_balance.findOne({
//           where: {
//             month: emp.month,
//             year: emp.year,
//             employeeId: emp.employeeId,
//             tenantId,
//           },
//           transaction: t,
//         });

//         if (leavedata) {
//           const allowedLeave = Number(leavedata?.totalAssigned ?? 0); // total assigned last month
//           const totalLeaveDays = Number(emp?.totalLeaveDays ?? 0); // from salary data
//           let newRemaining = 0;

//           // Apply your condition logic
//           if (totalLeaveDays > allowedLeave) {
//             newRemaining = 0 + 2;
//           } else if (totalLeaveDays < allowedLeave) {
//             newRemaining = allowedLeave - totalLeaveDays + 2;
//           } else {
//             newRemaining = 0 + 2;
//           }

//           // Create next month's leave record
//           await leave_balance.create(
//             {
//               tenantId,
//               leaveTypeId: leavedata?.leaveTypeId,
//               employeeId: emp.employeeId,
//               year: nextYear,
//               month: nextMonth,
//               usedLeaves: 0,
//               remainingLeaves: newRemaining.toFixed(1),
//               totalAssigned: (allowedLeave + 2).toFixed(1),
//               carryForwarded:
//                 (newRemaining - 2).toFixed(1) < 0
//                   ? 0
//                   : (newRemaining - 2).toFixed(1),
//               prevremainingLeaves: allowedLeave,
//               prevusedLeaves: emp?.totalLeaveDays,
//               status: "active",
//               createdBy,
//             },
//             { transaction: t }
//           );
//         }
//       }
//     }

//     // --- Bulk insert bill info ---
//     if (billInfoRecords.length > 0) {
//       await bill_info.bulkCreate(billInfoRecords, { transaction: t });
//     }

//     await t.commit();
//     if (skippedEmployees.length == employees.length) {
//       return Helper.response(
//         false,
//         "Salary Already Generated",
//         {
//           generatedCount: billRecords.length,
//           skippedCount: skippedEmployees.length,
//           skippedEmployees,
//           generatedSalaries: billRecords,
//         },
//         res,
//         200
//       );
//     } else {
//       return Helper.response(
//         true,
//         "Salary generation completed and next month leave added",
//         {
//           generatedCount: billRecords.length,
//           skippedCount: skippedEmployees.length,
//           skippedEmployees,
//           generatedSalaries: billRecords,
//         },
//         res,
//         200
//       );
//     }
//   } catch (error) {
//     await t.rollback();
//     console.error("Error saving salaries:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

exports.generateSalary = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const createdBy = req.users?.id;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }
  try {
    const employees = req.body;
    if (!tenantId || !employees || employees.length === 0) {
      return Helper.response(
        false,
        "Required fields are missing",
        {},
        res,
        400,
      );
    }

    const skippedEmployees = [];
    const billRecords = [];

    // Per-employee transactions avoid Postgres "out of shared memory"
    // (max_locks_per_transaction) when generating salary for many employees
    // in one long transaction.
    for (const emp of employees) {
      if (!emp.employeeId || !emp.components) continue;

      const t = await bill_info.sequelize.transaction();
      try {
      // --- Check if salary already generated ---
      const existing = await bill.findOne({
        where: {
          tenantId,
          employeeId: emp.employeeId,
          year: emp.year,
          month: emp.month,
          branchId,
        },
        transaction: t,
      });

      if (existing) {
        await t.rollback();
        skippedEmployees.push({
          employeeId: emp.employeeId,
          year: emp.year,
          month: emp.month,
          branchId,
          reason: "Salary already generated",
        });
        continue;
      }

      // --- Calculate leave used per leaveTypeId ---
      // Prefer leavestatus (paid vs unpaid). Approved sandwich BETWEEN leaves
      // must consume balance (classic sandwich). Skip absent-anchor pseudo rows only.
      const isPaidApprovedLeave = (lv) => {
        if (!lv || lv.compOffId || lv.isAbsentAnchor) return false;
        if (lv.leavestatus != null && lv.leavestatus !== "") {
          return String(lv.leavestatus).toLowerCase() === "approved";
        }
        return String(lv.status || "").toLowerCase() === "approved";
      };

      const isCLLeaveName = (name) => {
        const n = String(name || "").toLowerCase().trim();
        return n === "cl" || n === "casual leave" || n.includes("casual");
      };

      const leaveUsageMap = {};

      (emp.applysandwitchleave || []).forEach((lv) => {
        if (isPaidApprovedLeave(lv)) {
          if (!leaveUsageMap[lv.leaveTypeId]) leaveUsageMap[lv.leaveTypeId] = 0;
          leaveUsageMap[lv.leaveTypeId] += Number(lv.days || 0);
        }
      });

      // --- Update leave balances only for used leave types ---
      for (const leaveTypeId of Object.keys(leaveUsageMap)) {
        const usedDays = leaveUsageMap[leaveTypeId];
        const balance = emp.leavebalance.find(
          (l) => l.leaveTypeId == leaveTypeId,
        );

        if (balance) {
          const prevUsed = Number(balance.usedLeaves || 0);
          const prevRemaining = Number(balance.remainingLeaves || 0);
          const newUsed = prevUsed + usedDays;
          const newRemaining = Math.max(prevRemaining - usedDays, 0);

          await leave_balance.update(
            {
              usedLeaves: newUsed.toFixed(1),
              remainingLeaves: newRemaining.toFixed(1),
            },
            {
              where: {
                employeeId: emp.employeeId,
                tenantId,
                branchId,
                year: emp.year,
                month: emp.month,
                leaveTypeId,
              },
              transaction: t,
            },
          );
        }
      }

      // --- Deduct comp-off balance for approved comp-off leaves ---
      const compOffUsageMap = {};
      (emp.applysandwitchleave || []).forEach((lv) => {
        const approved =
          lv.leavestatus != null && lv.leavestatus !== ""
            ? String(lv.leavestatus).toLowerCase() === "approved"
            : String(lv.status || "").toLowerCase() === "approved";
        if (approved && lv.compOffId && !lv.isSandwich && !lv.isAbsentAnchor) {
          if (!compOffUsageMap[lv.compOffId]) compOffUsageMap[lv.compOffId] = 0;
          compOffUsageMap[lv.compOffId] += Number(lv.days || 0);
        }
      });

      for (const compOffId of Object.keys(compOffUsageMap)) {
        const daysUsed = compOffUsageMap[compOffId];
        const record = await comp_off.findOne({
          where: { id: compOffId, employeeId: emp.employeeId, tenantId },
          transaction: t,
        });
        if (record) {
          const newUsed = Number(record.usedDays || 0) + daysUsed;
          const newRemaining = Math.max(Number(record.remainingDays || 0) - daysUsed, 0);
          await comp_off.update(
            {
              usedDays: newUsed.toFixed(1),
              remainingDays: newRemaining.toFixed(1),
              status: newRemaining <= 0 ? "used" : "active",
            },
            { where: { id: compOffId }, transaction: t },
          );
        }
      }

      // --- Also update leave_balance for comp-off leave type ---
      const compOffLeaveTypeUsage = {};
      (emp.applysandwitchleave || []).forEach((lv) => {
        const approved =
          lv.leavestatus != null && lv.leavestatus !== ""
            ? String(lv.leavestatus).toLowerCase() === "approved"
            : String(lv.status || "").toLowerCase() === "approved";
        if (approved && lv.compOffId && lv.leaveTypeId && !lv.isSandwich && !lv.isAbsentAnchor) {
          if (!compOffLeaveTypeUsage[lv.leaveTypeId]) compOffLeaveTypeUsage[lv.leaveTypeId] = 0;
          compOffLeaveTypeUsage[lv.leaveTypeId] += Number(lv.days || 0);
        }
      });

      for (const leaveTypeId of Object.keys(compOffLeaveTypeUsage)) {
        const daysUsed = compOffLeaveTypeUsage[leaveTypeId];
        const balance = (emp.leavebalance || []).find((l) => l.leaveTypeId == leaveTypeId);
        if (balance) {
          const prevUsed = Number(balance.usedLeaves || 0);
          const prevRemaining = Number(balance.remainingLeaves || 0);
          const newUsed = prevUsed + daysUsed;
          const newRemaining = Math.max(prevRemaining - daysUsed, 0);
          await leave_balance.update(
            {
              usedLeaves: newUsed.toFixed(1),
              remainingLeaves: newRemaining.toFixed(1),
            },
            {
              where: {
                employeeId: emp.employeeId,
                tenantId,
                branchId,
                year: emp.year,
                month: emp.month,
                leaveTypeId,
              },
              transaction: t,
            },
          );
        }
      }

      // --- Update current month leave usage ---
      // await leave_balance.update(
      //   {
      //     usedLeaves: emp?.totalLeaveDays,
      //     remainingLeaves: 0,
      //   },
      //   {
      //     where: { employeeId: emp?.employeeId, tenantId, year: emp?.year },
      //     transaction: t,
      //   }
      // );

      // --- Create Salary Bill ---
      const billData = {
        tenantId,
        employeeId: emp.employeeId,
        year: Number(emp.year),
        month: Number(emp.month),
        bill_date: new Date(),
        net_amount: emp.basePay,
        branchId,
        full_days: emp?.fullDays || 0,
        absent_days: emp?.absentDays || 0,
        leave_taken: emp?.totalLeaveDays || 0,
        allowed_leave: emp?.allowedLeave || 0,
        half_day: emp?.halfDays || 0,
        late_attendance: emp?.lateDays || 0,
        bill_desc: "Auto-generated salary",
        status: "active",
        createdBy,
      };

      const billRow = await bill.create(billData, { transaction: t });

      // --- Bill Info (create inside this employee's transaction) ---
      const empBillInfoRecords = (emp.components || []).map((comp) => ({
        tenantId,
        branchId,
        employeeId: emp.employeeId,
        year: Number(emp.year),
        month: Number(emp.month),
        bill_date: new Date(),
        bill_id: billRow.bill_id,
        pay_component_id: comp.id,
        pay_code: comp.pay_code,
        amount: comp.pay_amount,
        status: "active",
        createdBy,
      }));
      if (empBillInfoRecords.length > 0) {
        await bill_info.bulkCreate(empBillInfoRecords, { transaction: t });
      }

      // Mark approved arrears for this payout month as paid (allowance inactivated)
      try {
        await markArrearsPaid(
          tenantId,
          branchId,
          emp.employeeId,
          emp.year,
          emp.month,
          billRow.bill_id,
          t,
        );
      } catch (arrearErr) {
        console.error("markArrearsPaid:", arrearErr?.message || arrearErr);
      }

      billRecords.push(billRow);

      // --- Prepare next month ---
      const currentMonth = Number(emp.month);
      const nextMonth = currentMonth == 12 ? 1 : currentMonth + 1;
      const nextYear =
        currentMonth == 12 ? Number(emp.year) + 1 : Number(emp.year);

      // --- Next month CL credit + carry-forward ---
      // Credit comes from the branch leave-credit setting.
      // Joining month: full credit before the cutoff day, half credit through the no-credit day, and 0 after that day.
      // During probation: probation monthly credit.
      // After probation: post-probation credit, plus the joining half credit once
      // in the month probation ends.
      // Remaining next month = unused CL this month (carry) + new month credit.
      const leaveCreditSettings = await loadLeaveCreditSettings(tenantId, branchId);
      for (const leaveData of emp.leavebalance || []) {
        if (!isCLLeaveName(leaveData.leave_name)) continue;

        const approvedCLLeaves = (emp.applysandwitchleave || []).filter(
          (lv) =>
            lv.leaveTypeId == leaveData.leaveTypeId &&
            isPaidApprovedLeave(lv),
        );

        const usedCLDays = approvedCLLeaves.reduce(
          (sum, lv) => sum + Number(lv.days || 0),
          0,
        );

        // Unused this month → carry into next month
        const prevRemaining = Number(leaveData.remainingLeaves || 0);
        const carryForward = Math.max(prevRemaining - usedCLDays, 0);

        const nextMonth = currentMonth == 12 ? 1 : currentMonth + 1;
        const nextYear =
          currentMonth == 12 ? Number(emp.year) + 1 : Number(emp.year);

        let monthlyCLAddition = leaveCreditSettings.postProbationCredit;
        const joiningDate =
          emp.joiningDate ||
          (
            await empPersonal.findOne({
              where: { id: emp.employeeId, tenantId, branchId },
              attributes: ["joiningDate"],
              raw: true,
              transaction: t,
            })
          )?.joiningDate;

        if (joiningDate) {
          const credit = casualLeaveCreditForMonth(joiningDate, nextYear, nextMonth, leaveCreditSettings);
          if (credit != null) monthlyCLAddition = credit;
        }

        // Next month balance = old unused CL + new credit
        const nextRemaining = carryForward + monthlyCLAddition;

        const existingLeave = await leave_balance.findOne({
          where: {
            employeeId: emp.employeeId,
            tenantId,
            branchId,
            year: nextYear,
            month: nextMonth,
            leaveTypeId: leaveData.leaveTypeId,
          },
          transaction: t,
        });

        if (existingLeave) {
          await leave_balance.update(
            {
              totalAssigned: monthlyCLAddition.toFixed(1),
              remainingLeaves: nextRemaining.toFixed(1),
              carryForwarded: carryForward.toFixed(1),
              prevremainingLeaves: carryForward.toFixed(1),
              prevusedLeaves: usedCLDays.toFixed(1),
              usedLeaves: 0,
            },
            { where: { id: existingLeave.id }, transaction: t },
          );
        } else {
          await leave_balance.create(
            {
              tenantId,
              employeeId: emp.employeeId,
              leaveTypeId: leaveData.leaveTypeId,
              year: nextYear,
              month: nextMonth,
              branchId,
              totalAssigned: monthlyCLAddition.toFixed(1),
              usedLeaves: 0,
              remainingLeaves: nextRemaining.toFixed(1),
              carryForwarded: carryForward.toFixed(1),
              prevremainingLeaves: carryForward.toFixed(1),
              prevusedLeaves: usedCLDays.toFixed(1),
              status: "active",
              createdBy,
            },
            { transaction: t },
          );
        }
      }

      await t.commit();
      } catch (empErr) {
        try {
          await t.rollback();
        } catch (_) {
          /* already rolled back */
        }
        console.error(
          `Error generating salary for employee ${emp.employeeId}:`,
          empErr,
        );
        skippedEmployees.push({
          employeeId: emp.employeeId,
          year: emp.year,
          month: emp.month,
          branchId,
          reason: empErr?.message || "Salary generation failed",
        });
      }
    }

    for (const billRow of billRecords) {
      await writeAudit({
        req,
        actionType: "SALARY_GENERATE",
        referenceId: billRow.id,
        employeeId: billRow.employeeId,
        oldValue: null,
        newValue: billRow,
        remarks: `Salary generated for ${billRow.month}/${billRow.year}`,
      });
    }

    if (billRecords.length === 0 && skippedEmployees.length > 0) {
      const allAlreadyGenerated = skippedEmployees.every(
        (s) => s.reason === "Salary already generated",
      );
      return Helper.response(
        false,
        allAlreadyGenerated
          ? "Salary Already Generated"
          : skippedEmployees[0]?.reason || "Salary generation failed",
        {
          generatedCount: billRecords.length,
          skippedCount: skippedEmployees.length,
          skippedEmployees,
          generatedSalaries: billRecords,
        },
        res,
        allAlreadyGenerated ? 200 : 500,
      );
    } else {
      return Helper.response(
        true,
        "Salary generation completed and next month CL leave added",
        {
          generatedCount: billRecords.length,
          skippedCount: skippedEmployees.length,
          skippedEmployees,
          generatedSalaries: billRecords,
        },
        res,
        200,
      );
    }
  } catch (error) {
    console.error("Error saving salaries:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

const {  cast } = require("sequelize");
const salarydoc = require("../../models/salarydoc");

exports.GeneratedSalaryList = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const createdBy = req.users?.id;

  try {
    const { employeeId, month, year, onlyDeductions } = req.body;
    const branchId = req.users && req.users.branchId;
    if (!branchId) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    if (!tenantId || !employeeId || employeeId.length === 0) {
      return Helper.response(
        false,
        "Required fields are missing",
        {},
        res,
        400,
      );
    }
    const result=await bill.findOne({
    attributes: [
    [
      fn(
        "COALESCE",
        fn(
          "SUM",
          cast(col("net_amount"), "DECIMAL")
        ),
        0
      ),
      "totalSum"
    ]
  ],
  where: {
    employeeId: { [Op.in]: employeeId },
    month,
    year,
    branchId,
    tenantId,
    // status: "active"
  },
  raw: true
});
const totalSum = Number(result?.totalSum) || 0;

// const total = Number(result?.dataValues?.total) || 0;
//   const totalSum = await bill.findOne('net_amount', {
//   where: {
//     employeeId: { [Op.in]: employeeId },
//     month,
//     year,
//     branchId,
//     tenantId,
//     status: "active"
//   }
// });

const finalTotal = parseFloat(totalSum) || 0;

console.log("Total Salary:", finalTotal);


    const GetSalaryListRaw = await bill.findAll({
      where: {
        employeeId: { [Op.in]: employeeId },
        month,
        branchId,
        year,
        tenantId,
        status: "active",
      },
      order: [["createdAt", "desc"]],
      raw: true,
    });

    const GetSalaryList = onlyDeductions
      ? GetSalaryListRaw.filter(
          (item) =>
            parseFloat(item.absent_days) > 0 ||
            parseFloat(item.late_attendance) > 3 ||
            parseFloat(item.half_day) > 0,
        )
      : GetSalaryListRaw;

    if (GetSalaryList.length == 0) {
      return Helper.response(false, "No Data Found", {}, res, 200);
    }

    // Monthly deduction per bill = saved DED rows (employee side; employer contributions excluded),
    // same split as the salary View popup. One batched query — shown as a clickable amount in the list.
    const monthlyDeductionByBill = {};
    try {
      const billIds = [...new Set(GetSalaryList.map((b) => b.bill_id).filter(Boolean))];
      if (billIds.length) {
        const dedInfo = await bill_info.findAll({
          where: { tenantId, branchId, month, year, pay_code: "DED", bill_id: { [Op.in]: billIds } },
          attributes: ["bill_id", "pay_component_id", "amount"],
          raw: true,
        });
        const compIds = [...new Set(dedInfo.map((d) => d.pay_component_id).filter(Boolean))];
        const comps = compIds.length
          ? await deductionS.findAll({ where: { tenantId, branchId, id: { [Op.in]: compIds } }, attributes: ["id", "name"], raw: true })
          : [];
        const nameById = Object.fromEntries(comps.map((c) => [c.id, c.name || ""]));
        for (const d of dedInfo) {
          if (/employer/i.test(nameById[d.pay_component_id] || "")) continue;
          monthlyDeductionByBill[d.bill_id] = (monthlyDeductionByBill[d.bill_id] || 0) + Number(d.amount || 0);
        }
      }
    } catch (e) {
      console.error("GeneratedSalaryList monthly deduction", e.message);
    }
    // Get start and end date of the month
    const startOfMonth = new Date(year, month - 1, 1);
    const endOfMonth = new Date(year, month, 0, 23, 59, 59);

    let data = await Promise.all(
      GetSalaryList.map(async (item) => {
        const personaldetail = await empPersonal.findOne({
          where: {
            id: item?.employeeId,
            branchId,
            // status: "active",
          },
        });
        let designation, department;
        if (personaldetail?.designationId) {
          designation = await Designation.findOne({
            where: {
              id: personaldetail?.designationId,
              branchId,
              status: "active",
            },
          });
        }
        if (personaldetail?.departmentId) {
          department = await Departments.findOne({
            where: {
              id: personaldetail?.departmentId,
              branchId,
              status: "active",
            },
          });
        }

        let bankDetails = await bankAccnt.findOne({
          where: {
            employeeId: personaldetail?.id,
            tenantId,
            branchId,
            status: "active",
          },
        });

        const Ctc = await Basic.findOne({
          where: {
            employeeId: item?.employeeId,
            tenantId,
            branchId,
            status: "active",
          },
        });
        const LeaveTaken = await leave_application.findAll({
          raw: true,
          where: {
            employeeId: item?.employeeId,
            tenantId,
            branchId,
            [Op.or]: [
              {
                fromDate: {
                  [Op.between]: [startOfMonth, endOfMonth],
                },
              },
              {
                toDate: {
                  [Op.between]: [startOfMonth, endOfMonth],
                },
              },
              {
                [Op.and]: [
                  { fromDate: { [Op.lte]: startOfMonth } },
                  { toDate: { [Op.gte]: endOfMonth } },
                ],
              },
            ],
          },
        });

        const leaveData = LeaveTaken || [];

        let fullDays = 0;
        let halfDays = 0;

        leaveData.forEach((leave) => {
          if (leave.days) {
            const days = Number(leave.days);
            if (leave.days == 0.5) {
              halfDays += 1; // store 0.5 day as 1 half day
              fullDays += Math.floor(days); // remaining goes to full days
            } else {
              fullDays += days;
            }
          }
        });

        // let prevMonth = month - 1;
        // let prevYear = year;

        // // Handle January → previous December
        // if (prevMonth == 0) {
        //   prevMonth = 12;
        //   prevYear = year - 1;
        // }

        const leaveBalance = await leave_balance.findOne({
          where: {
            month: month,
            year: year,
            branchId,
            employeeId: item?.employeeId,
            tenantId,
          },
        });

        // const Empdesignation=await Designation.findOne({
        //   where:{
        //     tenantId,
        //     employeeId,
        //     status:'active'
        //   }
        // })
        return {
          ...item,
          employeeName: `${personaldetail?.firstName} ${personaldetail?.lastName}`,
          empCode: personaldetail?.empCode,
          email: personaldetail?.email,
          joiningDate: personaldetail?.joiningDate,
          phone: personaldetail?.mobile,
          shift: personaldetail?.shift_id,
          designation: designation?.name,
          department: department?.name,
          bankAccount: bankDetails?.accountNumber,
          ifscCode: bankDetails?.ifscCode,
          net_amount: Math.round(item?.net_amount).toFixed(0) ?? 0,
          TotalSalary: Math.round(Ctc?.finalCTC / 12).toFixed(0) ?? 0,
          monthly_deduction: Math.round(monthlyDeductionByBill[item?.bill_id] || 0),
          leaveTaken: fullDays ?? 0,
          halfDays: halfDays ?? 0,
          allowedLeave:
            Number(leaveBalance?.remainingLeaves) +
            Number(leaveBalance?.usedLeaves),
          // 'designation':Empdesignation?.name
        };
      }),
    );

   data = data.sort((a, b) =>
  a.employeeName.localeCompare(b.employeeName)
);


    return Helper.response(true, "Salary generation completed",  {
    salaryList: data,
    totalAmount: finalTotal
  }, res, 200);
  } catch (error) {
    console.error("Error saving salaries:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

// exports.revertSalary = async (req, res) => {
//   const tenantId = req.users?.tenantId;
//   const createdBy = req.users?.id;

//   const t = await bill.sequelize.transaction();

//   try {
//     let { employeeId, month, year, id, bill_id } = req.body;

//     if (!tenantId || !employeeId || !month || !year || !id || !bill_id) {
//       return Helper.response(
//         false,
//         "Required fields are missing",
//         {},
//         res,
//         400
//       );
//     }

//     await bill.destroy({
//       where: { id },
//       transaction: t,
//     });

//     await bill_info.destroy({
//       where: { bill_id, month, year, employeeId },
//       transaction: t,
//     });

//     let nextMonth = parseInt(month);
//     let nextYear = parseInt(year);

//     if (nextMonth === 12) {
//       nextMonth = 1;
//       nextYear += 1;
//     } else {
//       nextMonth += 1;
//     }

//     const nextMonthLeave = await leave_balance.findOne({
//       where: {
//         month: nextMonth,
//         year: nextYear,
//         employeeId,
//         tenantId,
//       },
//       transaction: t,
//     });

//     if (nextMonthLeave) {
//       await leave_balance.destroy({
//         where: { id: nextMonthLeave.id },
//         transaction: t,
//       });
//     }

//     // 4️⃣ Restore current month's leave balance (before salary generation)
//     const currentMonthLeave = await leave_balance.findOne({
//       where: {
//         month,
//         year,
//         employeeId,
//         tenantId,
//       },
//       transaction: t,
//     });

//     if (currentMonthLeave) {
//       // revert to previous leave values
//       await leave_balance.update(
//         {
//           prevusedLeaves: nextMonthLeave.prevusedLeaves || 0,
//           remainingLeaves: nextMonthLeave.prevremainingLeaves || 0,
//           usedLeaves:0
//         },
//         {
//           where: {
//             month,
//             year,
//             tenantId,
//             employeeId,
//           },
//           transaction: t,
//         }
//       );
//     }

//     await t.commit();
//     return Helper.response(
//       true,
//       "Salary and leave reverted successfully",
//       {},
//       res,
//       200
//     );
//   } catch (error) {
//     if (!t.finished) await t.rollback();
//     console.error("Error reverting salary:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

// exports.generateSalary = async (req, res) => {
//   const t = await bill_info.sequelize.transaction();
//   const tenantId = req.users?.tenantId;
//   const createdBy = req.users?.id;

//   try {
//     const employees = req.body;

//     if (!tenantId || !employees || employees.length === 0) {
//       return Helper.response(
//         false,
//         "Required fields are missing",
//         {},
//         res,
//         400
//       );
//     }

//     const records = [];
//     const skippedEmployees = [];

//     for (const emp of employees) {
//       if (!emp.employeeId || !emp.components) continue;

//       const existing = await bill_info.findOne({
//         where: {
//           tenantId,
//           employeeId: emp.employeeId,
//           year: Number(emp.year),
//           month: Number(emp.month),
//         },
//         transaction: t,
//       });

//       if (existing) {
//         skippedEmployees.push({
//           employeeId: emp.employeeId,
//           year: emp.year,
//           month: emp.month,
//           reason: "Salary already generated",
//         });
//         continue;
//       }

//       emp.components.forEach((comp) => {
//         records.push({
//           tenantId,
//           employeeId: emp.employeeId,
//           year: Number(emp.year),
//           month: Number(emp.month),
//           bill_date: new Date(),

//           pay_component_id: comp.id,
//           pay_code: comp.pay_code,
//           amount: comp.pay_amount,
//           net_amount: parseInt(comp.finalAmount),

//           full_days: emp?.fullDays || 0,
//           absent_days: emp?.absentDays || 0,
//           hours_worked: emp?.hoursWorked || null,

//           bill_desc: "Auto-generated salary",
//           status: "active",
//           createdBy,
//         });
//       });
//     }

//     if (records.length === 0) {
//       await t.rollback();

//       return Helper.response(
//         false,
//         "All selected employees already have salary generated",
//         skippedEmployees,
//         res,
//         400
//       );
//     }

//         const billcreate = await bill.bulkCreate(records, { transaction: t });
//     const bills = await bill_info.bulkCreate(records, { transaction: t });
//     await t.commit();

//     const data = {
//       generatedCount: bills.length,
//       skippedCount: skippedEmployees.length,
//       skippedEmployees,
//       generatedSalaries: bills,
//     };
//     return Helper.response(true, "Salary generation completed", data, res, 200);
//   } catch (error) {
//     await t.rollback();
//     console.error("Error saving salaries:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

// exports.salarySetup = async (req, res) => {
//   try {
//     const { employeeId, CTC } = req.body;
//     const tenantId = req.users && req.users.tenantId;

//     if (!tenantId || !employeeId || !CTC) {
//       return Helper.response(false, "Required fields are missing", {}, res, 400);
//     }

//     const salaryComponents = await MasterComponents.findAll({
//       where: { tenantId, status: "active" }
//     });

//     if (!salaryComponents || salaryComponents.length === 0) {
//       return Helper.response(false, "Create Salary Component First", {}, res, 400);
//     }

//     const existingCTC = await Basic.findOne({
//       where: {
//         tenantId,
//         employeeId,
//         dependent: "CTC",
//         status: "active"
//       },
//     });

//     if (existingCTC) {
//       return Helper.response(false, "CTC Component Already Exists", {}, res, 400);
//     }

//     // 🔹 First calculate Basic
//     let basicAmount = 0;
//     let totalAmount = 0
//     const basicComp = salaryComponents.find(c => c.value_type === "basic_dependent");

//     if (basicComp) {
//       basicAmount = CTC * (basicComp.value / 100);
//     }

//     const records = salaryComponents.map((comp) => {
//       let amount = 0;
//       if (comp.component_name.toLowerCase() === "basic") {

//         if (comp.value_type === "percentage" || comp.value_type === "basic_dependent") {
//           amount = CTC * (comp.value / 100);
//         } else {
//           amount = Number(comp.amount);
//         }
//       }

//       else if (comp.component_type === "payable") {
//         if (comp.value_type === "percentage") {
//           amount = basicAmount * (comp.value / 100);
//         } else if (comp.value_type === "basic_dependent") {
//           amount = basicAmount * (comp.value / 100);
//         } else {
//           amount = Number(comp.amount);
//         }
//       }

//       else if (comp.component_type === "deductible") {
//         if (comp.value_type === "percentage") {
//           amount = (basicAmount * (comp.value / 100));
//         } else if (comp.value_type === "basic_dependent") {
//           amount = (basicAmount * (comp.value / 100));
//         } else {
//           amount = Number(comp.amount);
//         }
//       }
//       totalAmount = +amount

//       return {
//         employeeId,
//         tenantId,
//         componentId: comp.id,
//         component_name: comp.component_name,
//         component_type: comp.component_type,
//         value_type: comp.value_type,
//         value: comp.value,
//         calculated_amount: amount,
//         dependent_component_id: comp.dependent_component,
//         dependent: "CTC",
//         status: "active",
//       };
//     });
//     console.log(totalAmount)

//     return Helper.response(true, "Salary Components Created Successfully", records, res, 200);
//   } catch (error) {
//     console.error("Error in salary setup:", error);
//     return Helper.response(false, "Internal Server Error", [], res, 500);
//   }
// };

exports.revertSalary = async (req, res) => {
  const tenantId = req.users?.tenantId;
  const createdBy = req.users?.id;
  const branchId = req.users && req.users.branchId;
  if (!branchId) {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  let { employeeId, month, year, id, bill_id } = req.body;

  if (!tenantId || !employeeId || !month || !year || !id || !bill_id) {
    return Helper.response(
      false,
      "Required fields are missing",
      {},
      res,
      400,
    );
  }

  const t = await bill.sequelize.transaction();
  try {

    const oldBill = await bill.findOne({ where: { id }, raw: true, transaction: t });

    // 1️⃣ Delete salary bill and its bill info
    await bill.destroy({ where: { id }, transaction: t });
    await bill_info.destroy({
      where: { bill_id, month, year, employeeId },
      transaction: t,
    });

    // 2️⃣ Determine next month (for removing generated CL)
    let nextMonth = parseInt(month);
    let nextYear = parseInt(year);

    if (nextMonth == 12) {
      nextMonth = 1;
      nextYear += 1;
    } else {
      nextMonth += 1;
    }

    // 3️⃣ Fetch all next month leave records for this employee
    const nextMonthLeaves = await leave_balance.findAll({
      where: {
        month: nextMonth,
        year: nextYear,
        employeeId,
        tenantId,
        branchId,
      },
      transaction: t,
    });

    // 4️⃣ For each leaveType, revert previous month’s record and remove next month’s record
    for (const nextLeave of nextMonthLeaves) {
      const { leaveTypeId, prevusedLeaves, prevremainingLeaves } = nextLeave;

      // Delete next month’s leave entry
      await leave_balance.destroy({
        where: { id: nextLeave.id, branchId },
        transaction: t,
      });

      // Revert previous month leave balance
      const prevLeave = await leave_balance.findOne({
        where: {
          month,
          year,
          tenantId,
          employeeId,
          leaveTypeId,
          branchId,
        },
        transaction: t,
      });

      if (prevLeave) {
        await leave_balance.update(
          {
            usedLeaves: Number(prevusedLeaves || 0),
            remainingLeaves: Number(prevremainingLeaves || 0),
            updatedBy: createdBy,
          },
          {
            where: {
              id: prevLeave.id,
              branchId,
            },
            transaction: t,
          },
        );
      }
    }

    await t.commit();

    await writeAudit({
      req,
      actionType: "SALARY_REVERT",
      referenceId: id,
      employeeId,
      oldValue: oldBill,
      newValue: null,
      remarks: `Salary reverted for ${month}/${year}`,
    });

    return Helper.response(
      true,
      "Salary and related leave balances reverted successfully (by leaveTypeId)",
      {},
      res,
      200,
    );
  } catch (error) {
    if (!t.finished) await t.rollback();
    console.error("Error reverting salary:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.salarySetup = async (req, res) => {
  try {
    const { employeeId, CTC, startDate } = req.body;
    const tenantId = req.users && req.users.tenantId;
    const branchId = req.users && req.users.branchId;

    if (!branchId) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    if (!tenantId || !employeeId || !CTC || !startDate) {
      return Helper.response(
        false,
        "Required fields are missing",
        {},
        res,
        400,
      );
    }
    const checkBasic = await Basic.findOne({
      where: {
        employeeId,
        tenantId,
        branchId,
        status: "active",
      },
    });
    // if (checkBasic) {
    //   return Helper.response(
    //     false,
    //     "Data is already present in this range",
    //     {},
    //     res,
    //     400
    //   );
    // }

    const salaryComponents = await MasterComponents.findAll({
      where: {
        tenantId,
        branchId,
        status: "active",
        value_type: {
          [Op.ne]: "is_special", // not equal to 'is_special'
        },
      },
      raw: true,
    });

    if (!salaryComponents || salaryComponents.length === 0) {
      return Helper.response(
        false,
        "Create Salary Component First",
        {},
        res,
        400,
      );
    }

    let gross = 0;
    const computed = {};
    // const checkSalary = await Basic.findOne({
    //   where: {
    //     employeeId,
    //     tenantId,
    //     status: "active",
    //   },
    // });
    // if (checkSalary) {
    //   return Helper.response(
    //     false,
    //     "Salary Component Already Genrated",
    //     {},
    //     res,
    //     400
    //   );
    // }

    salaryComponents.forEach((comp) => {
      if (!comp.dependent_component || comp.value_type == "basic_dependent") {
        let amount = 0;

        if (comp.component_name.toLowerCase() == "basic") {
          amount = (CTC * Number(comp.value)) / 100;
        } else if (comp.value_type === "basic_dependent") {
          // All basic_dependent components (Basic+DA, HRA, etc.) are % of CTC
          amount = (CTC * Number(comp.value)) / 100;
        } else if (comp.value_type === "percentage" && !comp.dependent_component) {
          amount = (CTC * Number(comp.value)) / 100;
        } else if (comp.value_type === "fixed" && comp.amount) {
          amount = Number(comp.amount);
        }

        computed[comp.id] = amount;
      }
    });

    const resolveAmount = (comp) => {
      let amount = 0;
      if (comp.value_type === "percentage") {
        if (Array.isArray(comp.dependent_component)) {
          let baseSum = comp.dependent_component.reduce(
            (sum, depId) => sum + (computed[depId] || 0),
            0,
          );
          // If dependent IDs are stale/unresolved, fall back to basic component value
          if (baseSum === 0) {
            const basicComp = salaryComponents.find(
              (c) => c.value_type === "basic_dependent" && computed[c.id] > 0,
            );
            baseSum = basicComp ? computed[basicComp.id] : CTC;
          }
          amount = (baseSum * Number(comp.value)) / 100;
        } else {
          const base = computed[comp.dependent_component] || CTC;
          amount = (base * Number(comp.value)) / 100;
        }
      } else if (comp.value_type === "fixed" && comp.amount) {
        amount = Number(comp.amount);
      }
      return amount;
    };

    //  Second pass: calculate dependents
    salaryComponents.forEach((comp) => {
      if (!computed[comp.id]) {
        computed[comp.id] = resolveAmount(comp);
      }
    });

    //  Build records & calculate gross
    let employerContribution = 0;
    const records = salaryComponents.map((comp) => {
      let amount = computed[comp.id] || 0;

      if (
        comp.component_name.toLowerCase() === "Special Allowance" ||
        comp.component_name == "ESIC" ||
        comp.component_name == "ESIC Employer"
      ) {
        // Skip misc here, will calculate later
        amount = 0;
      }

      if (comp.component_type === "payable") gross += amount;
      // Add employer contributions (PF Employer, ESIC Employer, etc.)
      if (comp.component_name.toLowerCase().includes("employer")) {
        employerContribution += amount;
      }

      return {
        employeeId,
        tenantId,
        componentId: comp.id,
        component_name: comp.component_name,
        component_type: comp.component_type,
        value_type: comp.value_type,
        value: comp.value,
        calculated_amount: Number(amount.toFixed(2)),
        dependent_component_id: comp.dependent_component,
        dependent: "CTC",
        status: "active",
      };
    });
    // 🔹 Miscellaneous = CTC - Gross
    const miscAmount = CTC - Math.round(gross);

    // find Miscellaneous in records
    const miscIndex = records.findIndex(
      (r) => r.component_name == "Special Allowance",
    );

    if (miscIndex !== -1) {
      // update existing misc record
      records[miscIndex].calculated_amount = miscAmount > 0 ? miscAmount : 0;
    } else {
      // fallback: push a new one if not present in master
      records.push({
        employeeId,
        tenantId,
        component_name: "Misc. Allowance",
        component_type: "payable",
        value_type: "percentage",
        value: 0,
        calculated_amount: miscAmount ? Number(miscAmount.toFixed(2)) : 0,
        dependent: "CTC",
        componentId: Helper.generateUUID(),
        status: "active",
      });
    }

    gross += miscAmount;
    //  ESIC (Employee + Employer)
    const esicEmployee = gross * 0.0075; // 0.75%
    const esicEmployer = gross * 0.0325; // 3.25%
    employerContribution += esicEmployer;
    employerContribution = Math.round(employerContribution);
    records.push(
      {
        employeeId,
        tenantId,
        component_name: "ESIC (Employee)",
        component_type: "deductible",
        value_type: "fixed",
        calculated_amount: Number(esicEmployee.toFixed(2)),
        status: "active",
        value: 0.75,
        componentId: Helper.generateUUID(),
      },
      {
        employeeId,
        tenantId,
        component_name: "ESIC (Employer)",
        component_type: "deductible",
        value_type: "employer",
        calculated_amount: Number(esicEmployer.toFixed(2)),
        status: "active",
        value: 3.25,
        componentId: Helper.generateUUID(),
      },
    );

    // PF (Employee + Employer) – add only if not already in Salary Master
    const hasPFInMaster = salaryComponents.some(
      (c) =>
        c.component_name.toLowerCase().includes("pf") ||
        c.component_name.toLowerCase().includes("provident"),
    );
    if (!hasPFInMaster) {
      const basicCompForPF = salaryComponents.find(
        (c) => c.value_type === "basic_dependent" && computed[c.id] > 0,
      );
      const basicAnnual = basicCompForPF ? computed[basicCompForPF.id] : 0;
      // 12% of monthly basic, capped at ₹1800/month
      const pfMonthly = Math.min((basicAnnual / 12) * 0.12, 1800);
      const pfEmployee = Math.round(pfMonthly * 12);
      const pfEmployer = Math.round(pfMonthly * 12);
      employerContribution += pfEmployer;
      employerContribution = Math.round(employerContribution);
      records.push(
        {
          employeeId,
          tenantId,
          component_name: "PF (Employee)",
          component_type: "deductible",
          value_type: "fixed",
          calculated_amount: pfEmployee,
          status: "active",
          value: 12,
          componentId: Helper.generateUUID(),
        },
        {
          employeeId,
          tenantId,
          component_name: "PF (Employer)",
          component_type: "deductible",
          value_type: "employer",
          calculated_amount: pfEmployer,
          status: "active",
          value: 12,
          componentId: Helper.generateUUID(),
        },
      );
    }

    //  Total deductions
    const totalDeductions = Math.round(
      records
        .filter(
          (r) =>
            r.component_type === "deductible" &&
            !r.component_name.toLowerCase().includes("employer"),
        )
        .reduce((sum, r) => sum + r.calculated_amount, 0),
    );

    gross = Math.round(gross);
    //  Net Salary
    const netPayableSalary = gross - totalDeductions;
    const FinalDeduction = totalDeductions + employerContribution;
    let netCTC = CTC + employerContribution;
    const FinalRecord = {
      gross,
      totalDeductions,
      netPayableSalary,
      netCTC,
      FinalDeduction,
      employerContribution,
    };

    return Helper.response(
      true,
      "Salary Components Created Successfully",
      { records, FinalRecord },
      res,
      200,
    );
  } catch (error) {
    console.error("Error in salary setup:", error);
    return Helper.response(false, "Internal Server Error", [], res, 500);
  }
};

exports.updateSalarySetup = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const data = req.body;
    const bodyData = data.data;
    const tenantId = req.users?.tenantId;
    const employeeId = data.employeeId;
    const { empType } = req.body;
    const branchId = req.users && req.users.branchId;
    if (!branchId) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    if (!tenantId || !employeeId || !data.CTC) {
      await transaction.rollback();
      return Helper.response(
        false,
        "Required fields are missing",
        {},
        res,
        400,
      );
    }

    const empTypedetails = await EmploymentType.findOne({
      where: { id: empType, branchId },
      transaction,
    });

    const salaryComponents = await MasterComponents.findAll({
      where: { tenantId, branchId, status: "active" },
      raw: true,
      transaction,
    });

    if (!salaryComponents || salaryComponents.length === 0) {
      await transaction.rollback();
      return Helper.response(
        false,
        "Create Salary Component First",
        {},
        res,
        400,
      );
    }

    const existingDateCTC = await Basic.findOne({
      where: {
        tenantId,
        employeeId,
        branchId,
        startDate: data.startDate,
        status: "active",
      },
      transaction,
    });
    if (existingDateCTC) {
      await transaction.rollback();
      return Helper.response(
        false,
        `Data for the same date has already been created.`,
        {},
        res,
        400,
      );
    }
    const existingCTC = await Basic.findOne({
      where: {
        tenantId,
        employeeId,
        branchId,
        status: "active",
      },
      transaction,
    });

    // If existing CTC found → close old records
    if (existingCTC) {
      const endDate = new Date(data.startDate);
      endDate.setDate(endDate.getDate() - 1);

      await Basic.update(
        { endDate, status: "inactive" },
        {
          where: { employeeId, branchId, tenantId, status: "active" },
          transaction,
        },
      );

      await allowance.update(
        { endDate, status: "inactive" },
        {
          where: {
            employeeId,
            tenantId,
            branchId,
            status: "active",
            type: { [Op.ne]: "is_special" },
          },
          transaction,
        },
      );

      await deductionS.update(
        { endDate, status: "inactive" },
        {
          where: { employeeId, tenantId, branchId, status: "active" },
          transaction,
        },
      );
    }

    let allowanceRecords = [];
    let deductionRecords = [];
    let basicRecords = [];

    for (const item of bodyData) {
      if (
        item.value_type === "basic_dependent" &&
        item.component_type === "payable"
      ) {
        basicRecords.push({
          employeeId,
          tenantId,
          branchId,
          componentId: item.componentId,
          name: item.component_name,
          typeValue: item.value,
          type: item.value_type,
          amount:
            empTypedetails.duration_type === "half_paid"
              ? (data.CTC / 2).toFixed(0)
              : data.CTC,
          finalAmount:
            empTypedetails.duration_type === "half_paid"
              ? (item.calculated_amount / 2).toFixed(0)
              : item.calculated_amount,
          finalCTC: req.body?.FinalCTC,
          createdBy: req.users.id,
          dependent: "CTC",
          startDate: data.startDate,
          status: item.status,
        });
      }

      if (
        item.component_type === "payable" &&
        item.value_type !== "basic_dependent"
      ) {
        allowanceRecords.push({
          employeeId,
          tenantId,
          branchId,
          componentId: item.componentId,
          name: item.component_name,
          type: item.value_type,
          typeValue: item.value,
          finalAmount:
            empTypedetails.duration_type === "half_paid"
              ? (item.calculated_amount / 2).toFixed(0)
              : item.calculated_amount,
          status: item.status,
          startDate: data.startDate,
          dependent: data.dependent_component_id,
          createdBy: req.users.id,
        });
      }

      if (
        item.component_type === "deductible" &&
        item.value_type !== "basic_dependent"
      ) {
        deductionRecords.push({
          employeeId,
          tenantId,
          branchId,
          componentId: item.componentId,
          name: item.component_name,
          type: item.value_type,
          typeValue: item.value,
          finalAmount:
            empTypedetails.duration_type === "half_paid"
              ? (item.calculated_amount / 2).toFixed(0)
              : item.calculated_amount,
          status: item.status,
          startDate: data.startDate,
          dependent: data.dependent_component_id,
          createdBy: req.users.id,
        });
      }
    }

    const totalBasics = basicRecords.reduce(
      (sum, r) => sum + Number(r.finalAmount),
      0,
    );
    const totalAllowances = allowanceRecords.reduce(
      (sum, r) => sum + Number(r.finalAmount),
      0,
    );
    const totalDeductions = deductionRecords.reduce(
      (sum, r) => sum + Number(r.finalAmount),
      0,
    );

    const calculatedCTC = totalBasics + totalAllowances;

    // Uncomment if you want strict validation
    // if (calculatedCTC !== Number(data.CTC)) {
    //   await transaction.rollback();
    //   return Helper.response(
    //     false,
    //     `CTC mismatch: Expected ${data.CTC}, got ${calculatedCTC}`,
    //     {},
    //     res,
    //     400
    //   );
    // }

    if (basicRecords.length > 0)
      await Basic.bulkCreate(basicRecords, { transaction });
    if (allowanceRecords.length > 0)
      await allowance.bulkCreate(allowanceRecords, { transaction });
    if (deductionRecords.length > 0)
      await deductionS.bulkCreate(deductionRecords, { transaction });

    await transaction.commit();

    await writeAudit({
      req,
      actionType: existingCTC ? "SALARY_SETUP_UPDATE" : "SALARY_SETUP_CREATE",
      referenceId: employeeId,
      employeeId,
      oldValue: existingCTC,
      newValue: {
        CTC: data.CTC,
        startDate: data.startDate,
        basics: basicRecords,
        allowances: allowanceRecords,
        deductions: deductionRecords,
        totalCTC: calculatedCTC,
      },
      remarks: `Salary setup ${existingCTC ? "revised" : "created"} from ${data.startDate}`,
    });

    return Helper.response(
      true,
      "Salary Created Successfully",
      {
        basics: basicRecords,
        allowances: allowanceRecords,
        deductions: deductionRecords,
        totalCTC: calculatedCTC,
      },
      res,
      200,
    );
  } catch (error) {
    console.error("Error in salary setup:", error);
    await transaction.rollback();
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.getActiveSalaryComponents = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    const { employeeId } = req.body;
    const status = req.body?.status || "active";
    const branchId = req.users && req.users.branchId;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    if (!tenantId || !employeeId) {
      return Helper.response(
        false,
        "TenantId and employeeId required",
        [],
        res,
        400,
      );
    }

    // Include legacy rows saved with null branchId for this employee
    const branchFilter = { [Op.or]: [{ branchId }, { branchId: null }] };

    const basics = await Basic.findAll({
      where: { tenantId, employeeId, status, ...branchFilter },
      raw: true,
    });

    const allowances = await allowance.findAll({
      where: { tenantId, employeeId, status, ...branchFilter },
    });

    const deductions = await deductionS.findAll({
      where: {
        tenantId,
        employeeId,
        status,
        type: {
          [Op.ne]: "deduction",
        },
        ...branchFilter,
      },
    });

    if (
      basics.length === 0 &&
      allowances.length == 0 &&
      deductions.length == 0
    ) {
      return Helper.response(
        false,
        "No active salary components found",
        [],
        res,
        404,
      );
    }

    return Helper.response(
      true,
      "Active salary components",
      { basics, allowances, deductions },
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching salary components:", error);
    return Helper.response(
      false,
      error?.message || "Internal Server Error",
      [],
      res,
      500,
    );
  }
};
exports.getBillDetails = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    const branchId = req.users && req.users.branchId;

    if (!branchId) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    const { bill_id, year, month } = req.body;

    if (!tenantId || !bill_id) {
      return Helper.response(
        false,
        "TenantId and bill_id are required",
        [],
        res,
        400,
      );
    }

    if (!year || !month) {
      return Helper.response(
        false,
        "Year and Month are required",
        [],
        res,
        400,
      );
    }

    // Get salary records from bill_info
    const getSalaryData = await bill_info.findAll({
      where: {
        bill_id,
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
          where: { tenantId, branchId, id: item.pay_component_id },
          raw: true,
        });

        const allowances = await allowance.findOne({
          where: { tenantId, branchId, id: item.pay_component_id },
          raw: true,
        });

        const deductions = await deductionS.findOne({
          where: { tenantId, branchId, id: item.pay_component_id },
          raw: true,
        });
        
        const employeeDetails=await empPersonal.findOne({
          where:{tenantId, branchId, id:item.employeeId},
          raw:true
        })

        return {
          ...item,
          name:
            item.pay_code == "PAY"
              ? basics
                ? basics?.name
                : allowances?.name
              : deductions?.name,
          finalAmount: item.amount,
          shift: employeeDetails?.shift_id || null,
        };
      }),
    );

    if (!data.length) {
      return Helper.response(
        false,
        "No active salary components found",
        [],
        res,
        404,
      );
    }

    return Helper.response(true, "Active salary components", data, res, 200);
  } catch (error) {
    console.error("Error fetching salary components:", error);
    return Helper.response(false, "Internal Server Error", [], res, 500);
  }
};


exports.employeeMonthlyLeaveAttendanceDetails = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const branchId = req.users?.branchId;
    const shift_name = req.body?.shift_name;

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    const { employeeId, month, year } = req.body;

    if (!employeeId || !month || !year) {
      return Helper.response(
        false,
        "employeeId, month and year required",
        {},
        res,
        400,
      );
    }

    const startDate = moment(`${year}-${month}-01`, "YYYY-MM-DD");
    const endDate = startDate.clone().endOf("month");

    // Fetch employee joining date
    const empData = await empPersonal.findOne({
      where: { id: employeeId, branchId },
      attributes: ["id", "joiningDate", "week_off_days", "shift_id"],
      raw: true,
    });

    // =============================
    // FETCH DATA
    // =============================

    // Match on the date column (what updates write) as well as check_in_time,
    // so a corrected punch still shows even if the old check-in string is stale.
    const attendanceList = await attendance.findAll({
      where: {
        employeeId,
        tenantId,
        branchId,
        [Op.or]: [
          {
            date: {
              [Op.between]: [
                startDate.format("YYYY-MM-DD"),
                endDate.format("YYYY-MM-DD"),
              ],
            },
          },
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

    const leaveList = await leave_application.findAll({
      where: {
        employeeId,
        tenantId,
        branchId,
        status: { [Op.ne]: "self_declined" },
        [Op.and]: [
          where(fn("EXTRACT", literal('MONTH FROM "fromDate"')), month),
          where(fn("EXTRACT", literal('YEAR FROM "fromDate"')), year),
        ],
        // [Op.and]: [
        //   where(fn("EXTRACT", literal('MONTH FROM "toDate"')), month),
        //   where(fn("EXTRACT", literal('YEAR FROM "toDate"')), year),
        // ],
      },
      raw: true,
    });

    const holidayList = await holiday.findAll({
      where: {
        tenantId,
        branchId,
        [Op.and]: [
          where(fn("EXTRACT", literal('MONTH FROM "date"')), month),
          where(fn("EXTRACT", literal('YEAR FROM "date"')), year),
        ],
      },
      raw: true,
    });

    const shiftNameToUse = String(empData?.shift_id || shift_name || "").trim();
    // shift is a Postgres enum — lower() cannot run on it. Compare the enum value.
    const shiftMap = await Shift.findAll({
      where: {
        tenantId,
        branchId,
        ...(shiftNameToUse ? { shift: shiftNameToUse } : {}),
      },
      attributes: ["day_of_week", "is_week_off", "startTime", "endTime", "status"],
      raw: true,
    });

    const AttendanceSettings = await attendanceSetting.findOne({
      where: { tenantId, branchId },
      raw: true,
    });

    // =============================
    // PREPARE MAPS (FAST ACCESS)
    // =============================

    const attendanceMap = {};
    attendanceList.forEach((a) => {
      let date = null;
      if (a.date) {
        const d = moment(a.date, "YYYY-MM-DD", true);
        if (d.isValid()) date = d.format("YYYY-MM-DD");
      }
      if (
        !date &&
        a.check_in_time &&
        a.check_in_time !== "WEEK_OFF" &&
        a.check_in_time !== "WO" &&
        !/\bnull\b/i.test(String(a.check_in_time))
      ) {
        const parsed = moment(a.check_in_time);
        if (parsed.isValid()) date = parsed.format("YYYY-MM-DD");
      }
      // Week-off marker rows often only have date / month-year fields
      if (!date && (a.check_in_time === "WEEK_OFF" || a.check_in_time === "WO") && a.date) {
        const d = moment(a.date);
        if (d.isValid()) date = d.format("YYYY-MM-DD");
      }
      if (!date) return;
      const existing = attendanceMap[date];
      const isWo = a.check_in_time === "WEEK_OFF" || a.check_in_time === "WO";
      if (!existing) {
        attendanceMap[date] = a;
        return;
      }
      const existingIsWo =
        existing.check_in_time === "WEEK_OFF" || existing.check_in_time === "WO";
      // A real punch replaces a week-off marker. Two real punches: keep the latest edit.
      if (existingIsWo && !isWo) {
        attendanceMap[date] = a;
      } else if (existingIsWo === isWo) {
        const aTime = new Date(a.updatedAt || 0).getTime();
        const eTime = new Date(existing.updatedAt || 0).getTime();
        if (aTime >= eTime) attendanceMap[date] = a;
      }
    });

    const holidayTypeIds = [
      ...new Set(holidayList.map((h) => h.holiday_type).filter(Boolean)),
    ];
    const holidayTypeRows = holidayTypeIds.length
      ? await HolidayType.findAll({
          where: {
            id: { [Op.in]: holidayTypeIds },
            tenantId,
            branchId,
          },
          attributes: ["id", "name"],
          raw: true,
        })
      : [];
    const holidayTypeNameById = Object.fromEntries(
      holidayTypeRows.map((t) => [t.id, t.name]),
    );

    const holidayLabelFor = (h) => {
      if (!h) return "Holiday";
      const typeName = String(holidayTypeNameById[h.holiday_type] || h.name || "")
        .toLowerCase()
        .trim();
      if (typeName.includes("restrict")) return "Restricted Holiday";
      if (typeName.includes("gazett") || typeName.includes("gazette")) {
        return "Gazetted Holiday";
      }
      if (typeName.includes("national") || typeName.includes("public")) {
        return "Holiday";
      }
      // Fallback: use type name if present, else Holiday
      const pretty = String(holidayTypeNameById[h.holiday_type] || "").trim();
      return pretty || "Holiday";
    };

    const resolveLeaveDurationForDay = (leave, dayMoment) => {
      const start = moment(leave.fromDate).startOf("day");
      const end = moment(leave.toDate || leave.fromDate).startOf("day");
      const day = dayMoment.clone().startOf("day");
      const fromDur = leave.duration_type || "full";
      const toDur = leave.to_duration_type || fromDur;
      if (day.isSame(start, "day") && day.isSame(end, "day")) return fromDur;
      if (day.isSame(start, "day")) return fromDur;
      if (day.isSame(end, "day")) return toDur;
      return "full";
    };

    const leaveStatusLabel = (leave, dayMoment) => {
      if (!leave) return null;
      const dur = resolveLeaveDurationForDay(leave, dayMoment);
      if (dur === "first_half") return "Leave - First Half";
      if (dur === "second_half") return "Leave - Second Half";
      return "Leave - Full Day";
    };

    const holidayMap = {};
    holidayList.forEach((h) => {
      const key = moment(h.date).format("YYYY-MM-DD");
      holidayMap[key] = {
        ...h,
        holiday_type_name: holidayTypeNameById[h.holiday_type] || null,
        statusLabel: holidayLabelFor(h),
      };
    });

    const leaveMap = {};

    leaveList.forEach((l) => {
      // fallback logic
      let start = l.fromDate ? moment(l.fromDate) : null;
      let end = l.toDate ? moment(l.toDate) : null;

      // if both missing skip
      if (!start && !end) return;

      // if only one exists use same date
      if (!start && end) start = end.clone();
      if (start && !end) end = start.clone();

      // validate moment objects
      if (!start.isValid() || !end.isValid()) return;

      // loop through range
      while (start.isSameOrBefore(end)) {
        leaveMap[start.format("YYYY-MM-DD")] = l;

        start.add(1, "day");
      }
    });

    shiftMap.forEach((s) => {
      s.day_num =
        typeof s.day_of_week == "string"
          ? dayMap[s.day_of_week]
          : s.day_of_week;
    });

    const weekOffDays = shiftMap
      .filter((s) => s.is_week_off)
      .map((s) => s.day_num);

    // Employee-wise week off (fixed days + roster). No override => old logic.
    const weekOffEmp = { id: employeeId, week_off_days: empData?.week_off_days };
    const weekOffRosterMap = await WeekOff.loadRosterMap({
      tenantId,
      employeeIds: [employeeId],
      from: startDate,
      to: endDate,
    });

    // =============================
    // MAIN LOOP
    // =============================

    let attendanceData = [];

    const totalDays = endDate.date();

    for (let i = 1; i <= totalDays; i++) {
      const currentDate = moment(`${year}-${month}-${i}`, "YYYY-MM-DD");
      const dateStr = currentDate.format("YYYY-MM-DD");
      const dayNum = currentDate.day();
      const dayName = currentDate.format("dddd");
      const dayRows = shiftMap.filter(
        (s) => String(s.day_of_week || "").trim() === dayName,
      );
      const shiftRowForDay =
        dayRows.find((s) => s.status === "active" && !s.is_week_off) ||
        dayRows.find((s) => !s.is_week_off) ||
        dayRows[0] ||
        null;
      const hasWeekOffOverride = WeekOff.hasOverride({
        emp: weekOffEmp,
        date: dateStr,
        rosterMap: weekOffRosterMap,
      });
      const empShiftForDay = WeekOff.effectiveShiftRow({
        emp: weekOffEmp,
        date: dateStr,
        shiftRow: shiftRowForDay,
        shiftRows: shiftMap,
        rosterMap: weekOffRosterMap,
      });
      const isWeekOffDay = hasWeekOffOverride
        ? !!empShiftForDay?.is_week_off
        : weekOffDays.includes(dayNum);

      const entry = attendanceMap[dateStr];
      const holidayData = holidayMap[dateStr];
      const leaveData = leaveMap[dateStr];
      const isWoMarker =
        entry &&
        (entry.check_in_time === "WEEK_OFF" || entry.check_in_time === "WO");

      let status = "";

      // =============================
      // NO ATTENDANCE / WEEK-OFF MARKER
      // =============================

      if (!entry || isWoMarker) {
        if (holidayData) {
          status = holidayData.statusLabel || "Holiday";
        } else if (leaveData) {
          status = leaveStatusLabel(leaveData, currentDate);
        } else if (isWeekOffDay || isWoMarker) {
          status = "Week Off";
        } else {
          status = "Absent";
        }
      }

      // =============================
      // ATTENDANCE EXISTS
      // =============================
      else {
        const shiftForDay = empShiftForDay;

        if (!shiftForDay || shiftForDay.is_week_off) {
          if (holidayData) {
            status = holidayData.statusLabel || "Holiday";
          } else if (leaveData) {
            status = leaveStatusLabel(leaveData, currentDate);
          } else if (isWeekOffDay || shiftForDay?.is_week_off) {
            status = "Week Off";
          } else {
            status = "Absent";
          }
        } else {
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

          if (shiftEnd.isBefore(shiftStart)) {
            shiftEnd.add(1, "day");
          }

          const checkInRaw = String(entry.check_in_time || "");
          const checkOutRaw = String(entry.check_out_time || "");
          const badPunch =
            !checkInRaw ||
            !checkOutRaw ||
            /\bnull\b/i.test(checkInRaw) ||
            /\bnull\b/i.test(checkOutRaw);

          if (badPunch) {
            if (holidayData) status = holidayData.statusLabel || "Holiday";
            else if (leaveData) status = leaveStatusLabel(leaveData, currentDate);
            else if (isWeekOffDay) status = "Week Off";
            else status = "Absent";
          } else {
            const checkIn = moment(entry.check_in_time)
              .seconds(0)
              .milliseconds(0);
            const checkOut = alignOvernightCheckout(
              checkIn,
              moment(entry.check_out_time).seconds(0).milliseconds(0),
              shiftStart,
              shiftEnd,
            );

            const graceMinutes = AttendanceSettings?.graceMinutes || 0;
            const halfDayCutoffMin = AttendanceSettings?.halfDayThreshold || 0;
            const allowedTime = shiftStart.clone().add(graceMinutes, "minutes");
            const halfDayTime = shiftStart
              .clone()
              .add(halfDayCutoffMin, "minutes");
            const minutesLate = checkIn.diff(allowedTime, "minutes");
            const halfLeaveLabel = (() => {
              if (!leaveData) return null;
              const label = leaveStatusLabel(leaveData, currentDate);
              if (
                label === "Leave - First Half" ||
                label === "Leave - Second Half"
              ) {
                return label;
              }
              return null;
            })();
            const withHalfLeave = (attendanceLabel) =>
              halfLeaveLabel
                ? `${halfLeaveLabel} · ${attendanceLabel}`
                : attendanceLabel;

            // Half-day leave keeps its label and still shows On Time / Late.
            // Full-day leave on a punched day stays the leave label.
            if (leaveData && !halfLeaveLabel && (!checkIn.isValid() || !checkOut.isValid())) {
              status = leaveStatusLabel(leaveData, currentDate);
            } else if (minutesLate > 0) {
              const lateLabel =
                minutesLate >= 60
                  ? `Late by ${Math.floor(minutesLate / 60)} hr ${minutesLate % 60} min`
                  : `Late by ${minutesLate} min`;

              if (halfLeaveLabel) {
                status = withHalfLeave(
                  halfDayCutoffMin > 0 && checkIn.isAfter(halfDayTime)
                    ? `Half Day (${lateLabel})`
                    : lateLabel,
                );
              } else if (leaveData) {
                status = leaveStatusLabel(leaveData, currentDate);
              } else if (halfDayCutoffMin > 0 && checkIn.isAfter(halfDayTime)) {
                status = `Half Day (${lateLabel})`;
              } else {
                status = lateLabel;
              }
            } else if (checkOut.isBefore(shiftEnd)) {
              status = halfLeaveLabel
                ? withHalfLeave("Half Day")
                : leaveData
                  ? leaveStatusLabel(leaveData, currentDate)
                  : "Half Day";
            } else {
              status = halfLeaveLabel ? withHalfLeave("On Time") : "On Time";
            }
          }
        }
      }

      // Show each saved punch on its own, including first-half / second-half
      // leave days. A missing punch-out must not hide the check-in.
      const formatPunch = (raw) => {
        if (raw == null || isWoMarker) return null;
        const s = String(raw).trim();
        if (!s || s === "WEEK_OFF" || s === "WO" || /\bnull\b/i.test(s)) return null;
        const parsed = moment(
          s,
          ["YYYY-MM-DD HH:mm:ss", "YYYY-MM-DD HH:mm", "YYYY-MM-DDTHH:mm:ss", moment.ISO_8601],
          true,
        );
        const value = parsed.isValid() ? parsed : moment(s);
        return value.isValid() ? value.format("HH:mm") : null;
      };

      attendanceData.push({
        id: entry?.id,
        employeeId: employeeId,
        branchId: branchId,
        tenantId: tenantId,
        date: dateStr,
        checkIn: formatPunch(entry?.check_in_time),
        checkOut: formatPunch(entry?.check_out_time),
        status,
        day: currentDate.format("dddd"),
      });
    }

    // =============================
    // FORMAT LEAVE LIST
    // =============================

    const leaveMasterList = await leaveMaster.findAll({ raw: true });
    const leaveMasterMap = {};
    leaveMasterList.forEach((l) => {
      leaveMasterMap[l.id] = l.leaveName;
    });

    const formattedLeaveList = leaveList.map((item) => ({
      ...item,
      leave_type_name: leaveMasterMap[item.leaveTypeId] ?? "NA",
      duration_type_name:
        item.duration_type == "full"
          ? "Full Day"
          : item.duration_type == "first_half"
            ? "First Half"
            : "Second Half",
      to_duration_type_name:
        item.to_duration_type == "full"
          ? "Full Day"
          : item.to_duration_type == "first_half"
            ? "First Half"
            : "Second Half",
    }));

    // =============================
    // RESPONSE
    // =============================

    // Determine if joining date falls in this month
    const joiningDate = empData?.joiningDate || null;
    const joiningInMonth = joiningDate
      ? moment(joiningDate).isBetween(startDate, endDate, "day", "[]")
      : false;

    return Helper.response(
      true,
      "Employee monthly details fetched",
      {
        attendanceList: attendanceData,
        leaveList: formattedLeaveList,
        attendanceSetting: {
          graceMinutes: AttendanceSettings?.graceMinutes || 0,
          lateAllowanceMin: AttendanceSettings?.lateAllowanceMin || 0,
          halfDayThreshold: AttendanceSettings?.halfDayThreshold || 0,
          halfdayToAbsentMin: AttendanceSettings?.halfdayToAbsentMin || 0,
        },
        joiningDate,
        joiningInMonth,
      },
      res,
      200,
    );
  } catch (error) {
    console.error("Error:", error);

    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.saveSalaryDoc = async (req, res) => {

  try {

    const tenantId = req.users?.tenantId;
    const branchId = req.users?.branchId;
    const userId = req.users?.id;

    if (!branchId) {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
   
    if(!tenantId){
      return Helper.response(false,"Tenant Id is Required",{},res,200)
    }

    const {
      month,
      year,
      chequeNo,
      net_amount,
      bill_date
    } = req.body;

    // ======================
    // VALIDATION
    // ======================

    if (!month || !year) {
      return Helper.response(false, "Month & Year required", {}, res, 400);
    }

    if (!chequeNo) {
      return Helper.response(false, "Cheque number required", {}, res, 400);
    }

    // ======================
    // CHECK EXISTING RECORD
    // ======================

    const existing = await salarydoc.findOne({
      where: {
        tenantId,
        branchId,
        month,
        year,
        status: "active"
      }
    });

    let result;

    // ======================
    // UPDATE IF EXISTS
    // ======================

    const oldDoc = existing ? existing.toJSON() : null;

    if (existing) {

      await existing.update({
        chequeNo,
        net_amount,
        bill_date,
        updatedBy: userId
      });

      result = existing;

    } else {

      // ======================
      // CREATE NEW
      // ======================

      result = await salarydoc.create({
        tenantId,
        branchId,
        month,
        year,
        chequeNo,
        net_amount,
        bill_date,
        createdBy: userId
      });

    }

    await writeAudit({
      req,
      actionType: existing ? "SALARY_DOC_UPDATE" : "SALARY_DOC_CREATE",
      referenceId: result.id,
      oldValue: oldDoc,
      newValue: result,
      remarks: `Salary document ${existing ? "updated" : "saved"} for ${month}/${year}`,
    });

    // ======================
    // RESPONSE
    // ======================

    return Helper.response(
      true,
      existing ? "Salary document updated" : "Salary document saved",
      result,
      res,
      200
    );

  } catch (error) {

    console.error("Error saving salary document:", error);

    return Helper.response(false, error.message, {}, res, 500);

  }

};

exports.calculateAttendance = async (req, res) => {
  let { employeeId, month, year } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  let leavebalance;
  let data = [];
  if (!tenantId || !employeeId) {
    return Helper.response(
      false,
      "TenantId and employeeId required",
      [],
      res,
      400,
    );
  }

  try {
    const empData = await empPersonal.findAll({
      where: {
        id: {
          [Op.in]: employeeId,
        },
        branchId,
      },
      attributes: [
        "id",
        "shift_id",
        "joiningDate",
        "exitDate",
        "empType",
        "designationId",
        "firstName",
        "lastName",
        "empCode",
        "week_off_days",
      ],
      raw: true,
    });
    if (!empData || empData.length == 0) {
      return Helper.response(false, "Employee not found", [], res, 400);
    }
    const empById = Object.fromEntries(empData.map((e) => [e.id, e]));

    const checkshift = await Shift.findAll({
      where: {
        tenantId,
        branchId,
        shift: {
          [Op.ne]: empData.map((i) => i.shift_id).filter((s) => s != null)[0],
        },
      },
      raw: true,
    });
    if (!checkshift) {
      return Helper.response(false, "Create Shift First", [], res, 400);
    }
    // Attendance setting
    const deduction = await attendanceSetting.findOne({
      where: { tenantId, branchId },
    });
    const GRACE_MINUTES = deduction.graceMinutes;
    const HALF_DAY_THRESHOLD = deduction.halfdayToAbsentMin; // hours
    const HALF_DAY_CUTOFF_MINUTES = deduction.halfDayThreshold; // minutes
    const lateAllowanceMin = deduction.lateAllowanceMin;

    const employees = await bill.findAll({
      where: {
        employeeId: { [Op.in]: employeeId },
        tenantId,
        branchId,
        month,
        year,
      },
      raw: true,
      attributes: ["employeeId"],
    });

    // Skip employees whose salary is already generated — except for the read-only
    // deduction breakdown (internal call sets req.__includeGenerated, never from the client).
    if (!req.__includeGenerated) {
      employeeId = employeeId.filter((item) => {
        return !employees.some((emp) => emp.employeeId == item);
      });
    }
    // Real punches only — exclude uploaded Week Off markers (check_in_time = WEEK_OFF)
    const attendanceEmployees = await attendance.findAll({
      where: {
        employeeId: { [Op.in]: employeeId },
        month,
        branchId,
        year,
        tenantId,
        [Op.or]: [
          { is_present: true },
          {
            check_in_time: {
              [Op.and]: [
                { [Op.ne]: null },
                { [Op.notIn]: ["WEEK_OFF", "WO"] },
              ],
            },
          },
        ],
      },
      attributes: ["employeeId"],
      raw: true,
    });

    const employeesWithAttendance = attendanceEmployees.map(
      (emp) => emp.employeeId,
    );

    employeeId = employeeId.filter((id) =>
      employeesWithAttendance.includes(id),
    );

    if (employeeId.length == 0) {
      return Helper.response(
        false,
        "No attendance found for the selected month/year. Salary not generated.",
        {},
        res,
        200,
      );
    }

    // Preload shifts once — per-day Shift.findOne caused Postgres 53200
    // (out of shared memory / max_locks_per_transaction).
    const allShifts = await Shift.findAll({
      where: { tenantId, branchId },
      raw: true,
    });
    const shiftLookup = {};
    const shiftKey = (name) => String(name || "").trim().toLowerCase();
    const rowScore = (row) => {
      if (!row) return -1;
      const start = String(row.startTime || "");
      const end = String(row.endTime || "");
      const empty = start.startsWith("00:00") && end.startsWith("00:00");
      if (row.status === "active" && !row.is_week_off && !empty) return 3;
      if (row.status === "active") return 2;
      if (!empty && !row.is_week_off) return 1;
      return 0;
    };
    allShifts.forEach((s) => {
      const key = shiftKey(s?.shift);
      const day = String(s?.day_of_week || "").trim();
      if (!key || !day) return;
      if (!shiftLookup[key]) shiftLookup[key] = {};
      const existing = shiftLookup[key][day];
      // Same shift + weekday can have duplicates. Keep the real working row.
      if (rowScore(s) >= rowScore(existing)) {
        shiftLookup[key][day] = s;
      }
    });
    const getShiftForDay = (shiftName, dayName, requireActive = false) => {
      const row = shiftLookup[shiftKey(shiftName)]?.[dayName] || null;
      if (!row) return null;
      if (requireActive && row.status !== "active") return null;
      return row;
    };

    // Employee-wise week off (fixed days + date-wise roster). Without overrides
    // WeekOff.effectiveShiftRow returns the shift row unchanged (old behaviour).
    const weekOffRosterMap = await WeekOff.loadRosterMap({
      tenantId,
      employeeIds: employeeId,
      from: moment(`${year}-${String(month).padStart(2, "0")}-01`, "YYYY-MM-DD").startOf("month"),
      to: moment(`${year}-${String(month).padStart(2, "0")}-01`, "YYYY-MM-DD").endOf("month"),
    });
    const getEmpShiftForDay = (emp, date, requireActive = false) => {
      const dayName = moment(date).format("dddd");
      return WeekOff.effectiveShiftRow({
        emp,
        date,
        shiftRow: getShiftForDay(emp?.shift_id, dayName, requireActive),
        shiftRows: shiftLookup[shiftKey(emp?.shift_id)],
        rosterMap: weekOffRosterMap,
      });
    };

    // Holidays are month-scoped and shared across employees
    const monthStartStr = moment(
      `${year}-${String(month).padStart(2, "0")}-01`,
      "YYYY-MM-DD",
    )
      .startOf("month")
      .format("YYYY-MM-DD");
    const monthEndStr = moment(monthStartStr).endOf("month").format("YYYY-MM-DD");
    const holidayListShared = await holiday.findAll({
      where: {
        tenantId,
        branchId,
        date: { [Op.between]: [monthStartStr, monthEndStr] },
      },
      raw: true,
    });
    const holidayTypeIdsShared = [
      ...new Set(holidayListShared.map((item) => item.holiday_type).filter(Boolean)),
    ];
    const holidayTypeListShared = holidayTypeIdsShared.length
      ? await HolidayType.findAll({
          where: {
            id: { [Op.in]: holidayTypeIdsShared },
            tenantId,
            branchId,
            status: "active",
          },
          attributes: ["id", "name"],
          raw: true,
        })
      : [];
    const holidayTypeMapShared = Object.fromEntries(
      holidayTypeListShared.map((item) => [item.id, item.name]),
    );

    // Leave master names for the branch (avoid N+1 leaveMaster.findOne)
    const leaveMasterRows = await leaveMaster.findAll({
      where: { branchId },
      attributes: ["id", "leaveName", "leaveCode"],
      raw: true,
    });
    const leaveMasterById = Object.fromEntries(
      leaveMasterRows.map((r) => [r.id, r]),
    );

    // ---- Bulk preload (prevents Postgres 53200 lock exhaustion) ----
    const monthStartBound = moment(
      `${year}-${String(month).padStart(2, "0")}-01`,
      "YYYY-MM-DD",
    ).startOf("month");
    const monthEndBound = monthStartBound.clone().endOf("month");
    const monthStartFmt = monthStartBound.format("YYYY-MM-DD");
    const monthEndFmt = monthEndBound.format("YYYY-MM-DD");

    const safeAttMoment = (value) => {
      if (value == null) return null;
      const s = String(value).trim();
      if (!s || s === "WEEK_OFF" || s === "WO" || /\bnull\b/i.test(s)) return null;
      const strict = moment(
        s,
        ["YYYY-MM-DD HH:mm:ss", "YYYY-MM-DD HH:mm", "YYYY-MM-DDTHH:mm:ss", moment.ISO_8601],
        true,
      );
      if (strict.isValid()) return strict;
      // Reject garbage like "2026-09-06 null"
      if (!/^\d{4}-\d{2}-\d{2}/.test(s) || s.includes(" ")) {
        const onlyDate = s.slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(onlyDate) && /\bnull\b/i.test(s)) return null;
      }
      const loose = moment(s);
      return loose.isValid() ? loose : null;
    };

    const [ctcRows, empTypeRows, designationRows, allLeaveApps, allLeaveBalances, allMonthlyAtt] =
      await Promise.all([
        Basic.findAll({
          where: {
            tenantId,
            branchId,
            employeeId: { [Op.in]: employeeId },
            dependent: "CTC",
            status: "active",
          },
          raw: true,
        }),
        EmploymentType.findAll({
          where: { status: "active" },
          raw: true,
        }),
        (() => {
          const ids = [
            ...new Set(empData.map((e) => e.designationId).filter(Boolean)),
          ];
          if (!ids.length) return Promise.resolve([]);
          return Designation.findAll({
            where: { id: { [Op.in]: ids } },
            raw: true,
          });
        })(),
        leave_application.findAll({
          where: {
            employeeId: { [Op.in]: employeeId },
            branchId,
            // pending / rejected / self_declined → unpaid LOP when no punch
            status: {
              [Op.in]: [
                "pending",
                "recommended",
                "approved",
                "rejected",
                "self_declined",
              ],
            },
            [Op.or]: [
              { fromDate: { [Op.between]: [monthStartFmt, monthEndFmt] } },
              { toDate: { [Op.between]: [monthStartFmt, monthEndFmt] } },
              {
                fromDate: { [Op.lte]: monthStartFmt },
                toDate: { [Op.gte]: monthEndFmt },
              },
            ],
          },
          raw: true,
        }),
        leave_balance.findAll({
          where: {
            employeeId: { [Op.in]: employeeId },
            branchId,
            tenantId,
            year: Number(year),
            // month may be null on legacy rows — still include current month
            [Op.or]: [{ month: Number(month) }, { month: null }],
          },
          raw: true,
        }),
        attendance.findAll({
          where: {
            employeeId: { [Op.in]: employeeId },
            tenantId,
            branchId,
            [Op.or]: [
              { month: Number(month), year: Number(year) },
              { date: { [Op.between]: [monthStartFmt, monthEndFmt] } },
              {
                check_in_time: {
                  [Op.between]: [
                    `${monthStartFmt} 00:00:00`,
                    `${monthEndFmt} 23:59:59`,
                  ],
                },
              },
            ],
          },
          raw: true,
        }),
      ]);

    // Latest CTC per employee (by startDate <= month end)
    const ctcByEmp = {};
    ctcRows.forEach((row) => {
      const empId = row.employeeId;
      const start = row.startDate ? moment(row.startDate) : null;
      if (start && start.isAfter(monthEndBound)) return;
      const prev = ctcByEmp[empId];
      if (!prev || (start && moment(prev.startDate).isBefore(start))) {
        ctcByEmp[empId] = row;
      }
    });
    const empTypeById = Object.fromEntries(empTypeRows.map((r) => [r.id, r]));
    const designationById = Object.fromEntries(
      designationRows.map((r) => [r.id, r]),
    );
    const leaveAppsByEmp = {};
    allLeaveApps.forEach((row) => {
      const key = String(row.employeeId);
      if (!leaveAppsByEmp[key]) leaveAppsByEmp[key] = [];
      leaveAppsByEmp[key].push(row);
    });
    const leaveBalByEmp = {};
    allLeaveBalances.forEach((row) => {
      const key = String(row.employeeId);
      if (!leaveBalByEmp[key]) leaveBalByEmp[key] = [];
      // Prefer exact month row; keep null-month as fallback
      leaveBalByEmp[key].push({
        ...row,
        remainingLeaves: Number(row.remainingLeaves ?? 0),
        usedLeaves: Number(row.usedLeaves ?? 0),
        totalAssigned: Number(row.totalAssigned ?? 0),
        carryForwarded: Number(row.carryForwarded ?? 0),
        leave_name:
          leaveMasterById[row?.leaveTypeId]?.leaveName ||
          leaveMasterById[String(row?.leaveTypeId)]?.leaveName ||
          null,
      });
    });
    const attByEmp = {};
    allMonthlyAtt.forEach((row) => {
      const key = String(row.employeeId);
      if (!attByEmp[key]) attByEmp[key] = [];
      attByEmp[key].push(row);
    });

    // console.log("Proceeding salary generation for:", employeeId);
    let absentdaysArr = [];
    for (let i = 0; i < employeeId.length; i++) {
      absentdaysArr = [];
      let startDate = moment(
        `${year}-${String(month).padStart(2, "0")}-01`,
        "YYYY-MM-DD",
      ).startOf("month");
      let endDate = moment(startDate).endOf("month");
      const employee = empById[employeeId[i]] || null;
      let newEnddate;
      // Adjust end date based on exit date
      if (employee?.exitDate) {
        const exitMoment = moment(employee.exitDate);
        // If exit is before month end, end at exit date
        if (exitMoment.isBefore(endDate)) {
          newEnddate = exitMoment.clone();
        }
      }

      let effectiveStartDate = moment(startDate); // keep as Moment

      if (employee && employee.joiningDate) {
        const joiningMoment = moment(employee.joiningDate);

        const sameMonth =
          joiningMoment.month() == effectiveStartDate.month() &&
          joiningMoment.year() == effectiveStartDate.year();

        if (sameMonth && joiningMoment.isAfter(effectiveStartDate)) {
          effectiveStartDate = joiningMoment.clone(); // keep as Moment
          startDate = effectiveStartDate;
        }
      }
      const CtcValue = ctcByEmp[employeeId[i]] || null;
      if (!CtcValue) {
        continue;
      }
      // Prefer CTC whose startDate <= effectiveStartDate
      let ctcForEmp = CtcValue;
      const ctcCandidates = ctcRows.filter((r) => r.employeeId == employeeId[i]);
      if (ctcCandidates.length) {
        const eligible = ctcCandidates
          .filter((r) => !r.startDate || !moment(r.startDate).isAfter(effectiveStartDate))
          .sort((a, b) => moment(b.startDate || 0).valueOf() - moment(a.startDate || 0).valueOf());
        if (eligible.length) ctcForEmp = eligible[0];
      }
      if (!ctcForEmp) continue;

      const PersonalInfo = employee;
      const empTypeData = empTypeById[PersonalInfo?.empType] || null;
      const designationData = designationById[PersonalInfo?.designationId] || null;

      // Apply employment type rule on CTC
      let totalCTC = ctcForEmp?.amount;

      if (empTypeData?.duration_type == "half_paid") {
        totalCTC = totalCTC / 2;
      }

      const totalDaysInMonth = endDate.date();
      const perMonthSalary = totalCTC / 12;
      const perDaySalary = perMonthSalary / totalDaysInMonth;

      const empKey = String(employeeId[i]);
      // Applied leaves from preload
      let leaveRecords = [...(leaveAppsByEmp[empKey] || [])];
      leaveRecords = leaveRecords.map((item) => {
        const leaveTypeInfo =
          leaveMasterById[item.leaveTypeId] ||
          leaveMasterById[String(item.leaveTypeId)] ||
          {};
        const leaveName = String(leaveTypeInfo.leaveName || "").trim().toLowerCase();
        const leaveCode = String(leaveTypeInfo.leaveCode || "").trim().toLowerCase();
        const normalizedLeaveName = leaveName.replace(/\s+/g, " ");
        const appStatus = String(item.status || "").toLowerCase();
        // Only approved can be paid; pending/rejected/recommended/self_declined → unpaid LOP
        const paidStatus = appStatus === "approved" ? "approved" : "unpaid";
        return {
          ...item,
          leave_name: leaveTypeInfo.leaveName || null,
          leave_code: leaveTypeInfo.leaveCode || null,
          isRestrictedHolidayLeave:
            normalizedLeaveName.includes("restricted") || leaveCode.startsWith("rh"),
          leavestatus: paidStatus,
          // Rejected / self-declined still mark the day for LOP, but do not sandwich as "leave bridge"
          isLopLeave:
            appStatus === "pending" ||
            appStatus === "recommended" ||
            appStatus === "rejected" ||
            appStatus === "self_declined",
        };
      });
      // Prefer current-month balance rows; if only null-month legacy exists, use those
      const rawBal = leaveBalByEmp[empKey] || [];
      const monthBal = rawBal.filter((b) => Number(b.month) === Number(month));
      leavebalance = (monthBal.length ? monthBal : rawBal).map((b) => ({ ...b }));

      // Shared month holidays (preloaded) — same for every employee
      const holidayList = holidayListShared;
      const holidayTypeMap = holidayTypeMapShared;
      const holidayMap = Object.fromEntries(
        holidayList.map((item) => {
          const typeName = String(holidayTypeMap[item.holiday_type] || "").trim().toLowerCase();
          return [
            item.date,
            {
              ...item,
              holiday_type_name: holidayTypeMap[item.holiday_type] || null,
              isRestrictedHoliday: typeName.includes("restricted"),
            },
          ];
        }),
      );
      leaveRecords = leaveRecords.map((item) => {
        if (item.isRestrictedHolidayLeave) {
          return item;
        }
        const fromDate = item.fromDate;
        const toDate = item.toDate || item.fromDate;
        const isSingleDayRestrictedHoliday =
          fromDate &&
          toDate &&
          fromDate === toDate &&
          holidayMap[fromDate]?.isRestrictedHoliday;
        return {
          ...item,
          isRestrictedHolidayLeave: !!isSingleDayRestrictedHoliday,
        };
      });
      // Restricted holiday dates should only be treated as a sandwich-bridging
      // non-working day when the employee has actually applied leave for that
      // restricted holiday, and only if they were not present (attended) on it.
      const restrictedHolidayAppliedDates = new Set();
      leaveRecords
        .filter((item) => item.isRestrictedHolidayLeave)
        .forEach((item) => {
          const leaveStart = moment(item.fromDate);
          const leaveEnd = item.toDate ? moment(item.toDate) : moment(item.fromDate);
          for (
            let d = moment(leaveStart);
            d.isSameOrBefore(leaveEnd);
            d.add(1, "days")
          ) {
            restrictedHolidayAppliedDates.add(d.format("YYYY-MM-DD"));
          }
        });

      const restrictedHolidayDates = Object.keys(holidayMap).filter(
        (date) => holidayMap[date]?.isRestrictedHoliday,
      );
      // Monthly attendance from bulk preload (used for RH / sandwich / day loop)
      const monthlyAttRows = attByEmp[empKey] || attByEmp[String(employeeId[i])] || [];
      const attendanceByDate = {};
      monthlyAttRows.forEach((att) => {
        let dateKey = null;
        if (att.date) {
          const d = safeAttMoment(att.date) || moment(att.date, "YYYY-MM-DD", true);
          if (d && d.isValid()) dateKey = d.format("YYYY-MM-DD");
        } else if (
          att.check_in_time &&
          att.check_in_time !== "WEEK_OFF" &&
          att.check_in_time !== "WO"
        ) {
          const parsed = safeAttMoment(att.check_in_time);
          if (parsed) dateKey = parsed.format("YYYY-MM-DD");
        }
        if (!dateKey) return;
        const existing = attendanceByDate[dateKey];
        const isWo =
          att.check_in_time === "WEEK_OFF" || att.check_in_time === "WO";
        // Prefer real punch over week-off marker if both exist
        if (!existing || (!isWo && (existing.check_in_time === "WEEK_OFF" || existing.check_in_time === "WO"))) {
          attendanceByDate[dateKey] = att;
        }
      });

      const presentRestrictedHolidayDates = new Set();
      if (restrictedHolidayDates.length) {
        monthlyAttRows.forEach((att) => {
          if (
            !att?.check_in_time ||
            !att?.check_out_time ||
            att.check_in_time === "WEEK_OFF" ||
            att.check_in_time === "WO"
          ) {
            return;
          }
          const parsed = safeAttMoment(att.check_in_time);
          if (!parsed) return;
          const dateKey = parsed.format("YYYY-MM-DD");
          if (restrictedHolidayDates.includes(dateKey)) {
            presentRestrictedHolidayDates.add(dateKey);
          }
        });
      }

      const holidays = holidayList
        .filter((item) => {
          if (!holidayMap[item.date]?.isRestrictedHoliday) return true;
          return (
            restrictedHolidayAppliedDates.has(item.date) &&
            !presentRestrictedHolidayDates.has(item.date)
          );
        })
        .map((item) => item.date);

      const shiftWeekOffDates = [];
      for (let d = moment(startDate); d.isSameOrBefore(endDate); d.add(1, "days")) {
        const shift = getEmpShiftForDay(PersonalInfo, d, false);
        if (shift?.is_week_off) {
          shiftWeekOffDates.push(d.format("YYYY-MM-DD"));
        }
      }
      // Week off + restricted holidays. These days sandwich only when the
      // working day before and the working day after are both full-day absences.
      const restrictedHolidayDateList = Object.keys(holidayMap).filter(
        (date) => holidayMap[date]?.isRestrictedHoliday,
      );
      const sandwichNonWorkingDays = [
        ...new Set([
          ...holidays,
          ...shiftWeekOffDates,
          ...restrictedHolidayDateList,
        ]),
      ];
      const sandwichNonWorkingSet = new Set(sandwichNonWorkingDays);

      // Sandwich anchors are full-day absences only.
      // Approved leave, half-day leave, and a punch do not start a sandwich.
      // Example: absent Friday AND absent Monday => Sat/Sun sandwich.
      // Example: absent before AND after a restricted holiday => that gap sandwiches.
      // Approved CL on Friday + RH on Monday does not.
      const leaveDatesForSandwich = new Set();
      leaveRecords.forEach((item) => {
        const leaveStart = moment(item.fromDate);
        const leaveEnd = item.toDate ? moment(item.toDate) : moment(item.fromDate);
        for (let d = moment(leaveStart); d.isSameOrBefore(leaveEnd); d.add(1, "days")) {
          leaveDatesForSandwich.add(d.format("YYYY-MM-DD"));
        }
      });

      const presentDatesForSandwich = new Set();
      monthlyAttRows.forEach((att) => {
        // A real check-in means the day is not a full-day absence, even if
        // punch-out is missing (that day is already a half-day, not sandwich).
        if (
          !att?.check_in_time ||
          att.check_in_time === "WEEK_OFF" ||
          att.check_in_time === "WO"
        ) {
          return;
        }
        const parsed = safeAttMoment(att.check_in_time);
        if (parsed) presentDatesForSandwich.add(parsed.format("YYYY-MM-DD"));
        if (att.date) {
          const rowDate = moment(att.date);
          if (rowDate.isValid()) {
            presentDatesForSandwich.add(rowDate.format("YYYY-MM-DD"));
          }
        }
      });

      const absentAnchorLeaves = [];
      const defaultLeaveTypeId =
        leaveRecords.find((r) => !r.isRestrictedHolidayLeave)?.leaveTypeId ||
        leaveRecords[0]?.leaveTypeId ||
        null;

      for (let d = moment(startDate); d.isSameOrBefore(endDate); d.add(1, "days")) {
        const dateKey = d.format("YYYY-MM-DD");
        // Use shift week-off + holidays only (not hardcoded Sat/Sun)
        if (sandwichNonWorkingSet.has(dateKey)) continue;
        if (leaveDatesForSandwich.has(dateKey)) continue;
        if (presentDatesForSandwich.has(dateKey)) continue;

        absentAnchorLeaves.push({
          id: `absent-anchor-${employeeId[i]}-${dateKey}`,
          employeeId: employeeId[i],
          leaveTypeId: defaultLeaveTypeId,
          fromDate: dateKey,
          toDate: dateKey,
          duration_type: "full",
          to_duration_type: "full",
          days: 1,
          status: "pending",
          leavestatus: "unpaid",
          isAbsentAnchor: true,
          tenantId,
          branchId,
        });
      }

      // Only full-day absences can sit on either side of a week off or RH.
      let applysandwitchleave = Helper.applySandwichRule(
        absentAnchorLeaves,
        sandwichNonWorkingDays,
        startDate,
        endDate,
      );

      // Remove RH/absent anchors from sandwich result; keep real leaves + sandwich days
      applysandwitchleave = applysandwitchleave.filter(
        (item) =>
          !item.isRestrictedHolidayLeave &&
          !item.isRhSandwichAnchor &&
          !item.isAbsentAnchor &&
          !(item.isSandwich && restrictedHolidayAppliedDates.has(item.fromDate)),
      );

      // Keep the real applied leaves. Sandwich output only has absence-gap days,
      // so an approved CL (for example 6 Nov) must be added back or that day
      // is treated as "Attendance and Leave not available".
      applysandwitchleave = [
        ...applysandwitchleave,
        ...leaveRecords.filter((item) => !item.isRestrictedHolidayLeave),
        ...leaveRecords
          .filter((item) => item.isRestrictedHolidayLeave)
          .map((item) => ({
            ...item,
            leavestatus: item.status === "approved" ? "approved" : "unpaid",
          })),
      ];

      // // Apply sandwich rule
      // let applysandwitchleave = Helper.applySandwichRule(
      //   leaveRecords.filter((item) => !item.isRestrictedHolidayLeave),
      //   sandwichNonWorkingDays,
      //   startDate,
      //   endDate,
      // );
      // applysandwitchleave = [
      //   ...applysandwitchleave,
      //   ...leaveRecords
      //     .filter((item) => item.isRestrictedHolidayLeave)
      //     .map((item) => ({
      //       ...item,
      //       leavestatus: item.status === "approved" ? "approved" : "unpaid",
      //     })),
      // ];
      // Per-day duration: first day → duration_type, last → to_duration_type, middle → full
      const resolveLeaveDurationForDay = (leave, dayMoment) => {
        const start = moment(leave.fromDate).startOf("day");
        const end = moment(leave.toDate || leave.fromDate).startOf("day");
        const day = dayMoment.clone().startOf("day");
        const fromDur = leave.duration_type || "full";
        const toDur = leave.to_duration_type || fromDur;
        if (day.isSame(start, "day") && day.isSame(end, "day")) return fromDur;
        if (day.isSame(start, "day")) return fromDur;
        if (day.isSame(end, "day")) return toDur;
        return "full";
      };

      const leaveDateMap1 = {};
      for (const leave of applysandwitchleave) {
        const leaveStart = moment(leave.fromDate);

        // Handle case when toDate is null → treat as single-day leave
        const leaveEnd = leave.toDate
          ? moment(leave.toDate)
          : moment(leave.fromDate);

        for (
          let d = moment(leaveStart);
          d.isSameOrBefore(leaveEnd);
          d.add(1, "days")
        ) {
          const dateKey = d.format("YYYY-MM-DD");
          const newType = resolveLeaveDurationForDay(leave, d);
          const prev = leaveDateMap1[dateKey];
          // Same date: first_half + second_half → full day
          if (
            prev &&
            ((prev === "first_half" && newType === "second_half") ||
              (prev === "second_half" && newType === "first_half"))
          ) {
            leaveDateMap1[dateKey] = "full";
          } else if (prev === "full" || newType === "full") {
            leaveDateMap1[dateKey] = "full";
          } else {
            leaveDateMap1[dateKey] = newType;
          }
        }
      }

      // Adjust leave records
      const nonRestrictedLeaves = applysandwitchleave.filter(
        (item) => !item.isRestrictedHolidayLeave,
      );
      const restrictedHolidayLeaves = applysandwitchleave
        .filter((item) => item.isRestrictedHolidayLeave)
        .map((item) => ({
          ...item,
          leavestatus: item.status === "approved" ? "approved" : "unpaid",
        }));

      // Comp-off leaves use comp_off balance, not regular leave_balance
      const compOffLeaveIds = nonRestrictedLeaves
        .filter((r) => r.compOffId)
        .map((r) => r.compOffId);
      const compOffRecords = compOffLeaveIds.length
        ? await comp_off.findAll({
            where: { id: { [Op.in]: compOffLeaveIds } },
            raw: true,
          })
        : [];
      const compOffMap = Object.fromEntries(
        compOffRecords.map((r) => [r.id, r]),
      );
      const compOffLeaves = nonRestrictedLeaves
        .filter((r) => r.compOffId)
        .map((r) => {
          const compOffRecord = compOffMap[r.compOffId];
          const isValid =
            compOffRecord &&
            (compOffRecord.status === "used" ||
              compOffRecord.status === "active");
          return {
            ...r,
            leavestatus:
              r.status === "approved" && isValid ? "approved" : "unpaid",
            isCompOff: true,
          };
        });
      const normalLeaves = nonRestrictedLeaves.filter((r) => !r.compOffId);

      leaveRecords = [
        ...Helper.adjustLeaveRecords(leavebalance, normalLeaves),
        ...compOffLeaves,
        ...restrictedHolidayLeaves,
      ];

      // After balance adjust: mark Sat/Sun/holidays inside leave span as sandwich
      // (e.g. approved leave 10–25 with balance 5 → approved 10–14 + unpaid 15–25,
      //  weekends 15–16, 22–23 become sandwich days)
      const nonWorkingSetForLeaveSandwich = new Set([
        ...sandwichNonWorkingDays,
      ]);
      const weekendSandwichLeaves = [];
      const coveredSandwichDates = new Set(
        leaveRecords.filter((l) => l.isSandwich).map((l) => l.fromDate),
      );

      leaveRecords
        .filter((l) => !l.isSandwich && !l.isRestrictedHolidayLeave)
        .forEach((leave) => {
          const leaveStart = moment(leave.fromDate);
          const leaveEnd = leave.toDate
            ? moment(leave.toDate)
            : moment(leave.fromDate);
          for (
            let d = moment(leaveStart);
            d.isSameOrBefore(leaveEnd);
            d.add(1, "days")
          ) {
            const dateKey = d.format("YYYY-MM-DD");
            // Only shift week-offs + holidays (not hardcoded Sat/Sun)
            if (!nonWorkingSetForLeaveSandwich.has(dateKey)) continue;
            if (coveredSandwichDates.has(dateKey)) continue;
            coveredSandwichDates.add(dateKey);
            weekendSandwichLeaves.push({
              id: `sandwich-${employeeId[i]}-${dateKey}`,
              employeeId: employeeId[i],
              leaveTypeId: leave.leaveTypeId,
              fromDate: dateKey,
              toDate: dateKey,
              duration_type: "full",
              to_duration_type: "full",
              days: 1,
              status: leave.leavestatus === "approved" ? "approved" : "pending",
              leavestatus: leave.leavestatus || "unpaid",
              isSandwich: true,
              tenantId,
              branchId,
            });
          }
        });

      if (weekendSandwichLeaves.length) {
        leaveRecords = [...leaveRecords, ...weekendSandwichLeaves];
      }

      // Approved sandwich must consume leave balance; excess sandwich → unpaid LOP
      const sandwichByType = {};
      leaveRecords.forEach((rec) => {
        if (!rec.isSandwich || rec.leavestatus !== "approved" || rec.isAbsentAnchor) return;
        const key = String(rec.leaveTypeId);
        if (!sandwichByType[key]) sandwichByType[key] = [];
        sandwichByType[key].push(rec);
      });
      Object.keys(sandwichByType).forEach((typeId) => {
        const bal = (leavebalance || []).find((b) => b.leaveTypeId == typeId);
        let remaining = Number(bal?.remainingLeaves ?? 0);
        const approvedRealDays = leaveRecords
          .filter(
            (r) =>
              r.leaveTypeId == typeId &&
              !r.isSandwich &&
              !r.isAbsentAnchor &&
              r.leavestatus === "approved",
          )
          .reduce((s, r) => s + Number(r.days || 0), 0);
        remaining = Math.max(remaining - approvedRealDays, 0);
        sandwichByType[typeId]
          .sort((a, b) => String(a.fromDate).localeCompare(String(b.fromDate)))
          .forEach((rec) => {
            const need = Number(rec.days || 1);
            if (remaining >= need) {
              remaining -= need;
              rec.leavestatus = "approved";
              rec.status = "approved";
            } else {
              rec.leavestatus = "unpaid";
              rec.status = "pending";
            }
          });
      });

      // Response should reflect balance-split leave + weekend sandwich
      applysandwitchleave = leaveRecords;

      const leaveDateMap = {};
      for (const leave of leaveRecords) {
        const leaveStart = moment(leave.fromDate);

        // Handle null toDate safely again
        const leaveEnd = leave.toDate
          ? moment(leave.toDate)
          : moment(leave.fromDate);

        for (
          let d = moment(leaveStart);
          d.isSameOrBefore(leaveEnd);
          d.add(1, "days")
        ) {
          const dateKey = d.format("YYYY-MM-DD");
          const existing = leaveDateMap[dateKey];
          const newType = resolveLeaveDurationForDay(leave, d);
          let resolvedType = newType;
          let resolvedStatus = leave.leavestatus;
          // Same date: first_half + second_half → full day (both halves covered)
          if (existing) {
            const prev = existing.duration_type;
            if (
              (prev === "first_half" && newType === "second_half") ||
              (prev === "second_half" && newType === "first_half")
            ) {
              resolvedType = "full";
              resolvedStatus =
                existing.leavestatus === "approved" &&
                leave.leavestatus === "approved"
                  ? "approved"
                  : "unpaid";
            } else if (prev === "full" || newType === "full") {
              resolvedType = "full";
              // Keep unpaid if either side is unpaid when overlapping a full day
              resolvedStatus =
                existing.leavestatus === "approved" &&
                leave.leavestatus === "approved"
                  ? "approved"
                  : existing.leavestatus === "unpaid" ||
                      leave.leavestatus === "unpaid"
                    ? "unpaid"
                    : leave.leavestatus;
            }
          }
          // Prefer explicit sandwich record flags when merging overlapping spans
          leaveDateMap[dateKey] = {
            duration_type: resolvedType,
            leavestatus: resolvedStatus,
            status: leave.status || existing?.status || null,
            isLopLeave: !!(leave.isLopLeave || existing?.isLopLeave),
            isRestrictedHolidayLeave:
              !!leave.isRestrictedHolidayLeave ||
              !!existing?.isRestrictedHolidayLeave,
            isSandwich:
              !!leave.isSandwich ||
              !!existing?.isSandwich ||
              nonWorkingSetForLeaveSandwich.has(dateKey),
            isCompOff: !!leave.isCompOff || !!existing?.isCompOff,
          };
        }
      }

      // Collect working days with shifts
      const workingDays = [];
      let dynamicWorkingDays = 0;

      for (let d = moment(startDate); d <= endDate; d.add(1, "days")) {
        const shift = getEmpShiftForDay(PersonalInfo, d, true);

        workingDays.push({ date: d.clone(), shift });
        dynamicWorkingDays++;
      }

      let fullDays = 0;
      let halfDays = 0;
      let lateDays = 0;
      let graceLateCount = 0;
      let absentDays = 0;
      const getMonthlyAttendance = monthlyAttRows;

      // Pending, rejected, or approved-but-no-balance leave deducts salary.
      // Sandwich unpaid is handled on its own. Paid approved leave is unchanged.
      const leaveAppStatusOf = (leave) =>
        String(leave?.status || "").toLowerCase();
      const isUnpaidCutLeave = (leave) => {
        if (!leave || leave.isSandwich) return false;
        if (leave.leavestatus == "approved") return false;
        const appStatus = leaveAppStatusOf(leave);
        return (
          leave.leavestatus == "unpaid" ||
          leave.isLopLeave ||
          ["pending", "recommended", "rejected", "self_declined"].includes(
            appStatus,
          )
        );
      };

      for (let entry of workingDays) {
        const date = entry.date;
        const shift = entry.shift;
        const dayStr = date.format("YYYY-MM-DD");

        const startOfDayUTC = `${dayStr} 00:00:00`;
        const endOfDayUTC = `${dayStr} 23:59:59`;
        if (new Date(newEnddate) < new Date(date)) {
          absentdaysArr.push({
            units: 1,
            date: dayStr,
            reason: "Left Employee",
          });
          absentDays++;
          continue;
        }
        if (!shift || shift.is_week_off) {
          const sandwichLeave = leaveDateMap[dayStr];
          // Unpaid sandwich, pending, rejected, or balance-unpaid leave on week-off deducts.
          if (
            sandwichLeave?.isSandwich &&
            sandwichLeave.leavestatus === "unpaid"
          ) {
            absentdaysArr.push({
              units: 1,
              date: dayStr,
              reason: "Sandwich leave unpaid",
            });
            absentDays++;
          } else if (isUnpaidCutLeave(sandwichLeave)) {
            absentdaysArr.push({
              units: 1,
              date: dayStr,
              reason: `Leave ${leaveAppStatusOf(sandwichLeave) || sandwichLeave.leavestatus || "unpaid"} - LOP`,
            });
            absentDays++;
          } else if (sandwichLeave?.leavestatus === "approved") {
            // Paid leave on week-off / holiday (e.g. 15 Aug within leave) → count as leave
            if (
              sandwichLeave?.duration_type === "first_half" ||
              sandwichLeave?.duration_type === "second_half"
            ) {
              halfDays++;
            } else {
              fullDays++;
            }
          } else {
            fullDays++;
          }
          continue;
        }
        if (getMonthlyAttendance && getMonthlyAttendance.length > 0) {
          if (!shift || shift.is_week_off) {
            fullDays++;
            continue;
          }
        }
        // else if(getMonthlyAttendance.length == 0)
        //   {
        //         absentDays++;
        //     continue;
        // }

        // In-memory day punch (preloaded) — avoids per-day DB findOne lock pressure
        let attendances = attendanceByDate[dayStr] || null;
        const isWeekOffMarker =
          attendances &&
          (attendances.check_in_time === "WEEK_OFF" ||
            attendances.check_in_time === "WO");
        const hasRealCheckIn =
          attendances &&
          !isWeekOffMarker &&
          !!safeAttMoment(attendances.check_in_time);
        const hasRealCheckOut =
          attendances &&
          !isWeekOffMarker &&
          !!safeAttMoment(attendances.check_out_time);
        // Punch in without punch out is a half day, not a full absence.
        if (hasRealCheckIn && !hasRealCheckOut) {
          absentdaysArr.push({
            units: 0.5,
            date: dayStr,
            reason: "Punch out missing halfDays",
          });
          halfDays++;
          continue;
        }
        // console.log(attendances,"attendance data")
        // console.log(startOfDayUTC,endOfDayUTC)
        if (
          !attendances ||
          isWeekOffMarker ||
          !attendances.check_in_time ||
          !attendances.check_out_time
        ) {
          const leaveType = leaveDateMap[dayStr];
          const holidaydata = holidayMap[dayStr];
          const isPaidLeave = leaveType?.leavestatus == "approved";

          if (
            holidaydata?.isRestrictedHoliday &&
            leaveType?.isRestrictedHolidayLeave &&
            isPaidLeave
          ) {
            fullDays++;
          } else if (isPaidLeave) {
            if (
              leaveType?.duration_type == "first_half" ||
              leaveType?.duration_type == "second_half"
            ) {
              halfDays++;
            } else {
              fullDays++;
            }
          } else if (isUnpaidCutLeave(leaveType)) {
            // Pending, rejected, or balance-exhausted unpaid leave with no punch.
            absentdaysArr.push({
              units: 1,
              date: dayStr,
              reason: `Leave ${leaveAppStatusOf(leaveType) || leaveType.leavestatus || "unpaid"} - LOP`,
            });
            absentDays++;
          } else if (
            leaveType?.isSandwich &&
            leaveType.leavestatus === "unpaid"
          ) {
            absentdaysArr.push({
              units: 1,
              date: dayStr,
              reason: "Sandwich leave unpaid",
            });
            absentDays++;
          } else if (holidaydata && !holidaydata.isRestrictedHoliday) {
            fullDays++;
          } else if (leaveType?.duration_type == "half_full") {
            absentdaysArr.push({
              units: 0.5,
              date: dayStr,
              reason: "halfDays applied",
            });
            halfDays++;
          } else {
            absentdaysArr.push({
              units: 1,
              date: dayStr,
              reason: "Attendance and Leave not available",
            });
            absentDays++;
          }
          continue;
        }

        // const shiftStart = moment(
        //   `${dayStr} ${shift.startTime}`,
        //   "YYYY-MM-DD HH:mm:ss"
        // );
        const shiftStart = (
          clockOnDate(dayStr, shift.startTime) ||
          moment(`${dayStr} ${shift.startTime}`, "YYYY-MM-DD HH:mm:ss")
        )
          .clone()
          .seconds(0)
          .milliseconds(0);

        const checkInRaw = safeAttMoment(attendances.check_in_time);
        const checkOutRaw = safeAttMoment(attendances.check_out_time);
        if (!checkInRaw || !checkOutRaw) {
          // Corrupt punch (e.g. "2026-09-06 null") — treat as no attendance
          const leaveTypeBad = leaveDateMap[dayStr];
          if (isUnpaidCutLeave(leaveTypeBad)) {
            absentdaysArr.push({
              units: 1,
              date: dayStr,
              reason: `Leave ${leaveAppStatusOf(leaveTypeBad) || leaveTypeBad.leavestatus || "unpaid"} - LOP`,
            });
            absentDays++;
          } else if (leaveTypeBad?.leavestatus == "approved") {
            if (
              leaveTypeBad.duration_type == "first_half" ||
              leaveTypeBad.duration_type == "second_half"
            ) {
              halfDays++;
            } else {
              fullDays++;
            }
          } else {
            absentdaysArr.push({
              units: 1,
              date: dayStr,
              reason: "Invalid attendance punch",
            });
            absentDays++;
          }
          continue;
        }
        const checkIn = checkInRaw.clone().seconds(0).milliseconds(0);
        const shiftEndClock = (
          clockOnDate(dayStr, shift.endTime) ||
          moment(`${dayStr} ${shift.endTime}`, "YYYY-MM-DD HH:mm:ss")
        )
          .clone()
          .seconds(0)
          .milliseconds(0);
        const checkOut = alignOvernightCheckout(
          checkIn,
          checkOutRaw.clone().seconds(0).milliseconds(0),
          shiftStart,
          shiftEndClock,
        );

        const workedHours = moment.duration(checkOut.diff(checkIn)).asHours();
        const graceTime = shiftStart.clone().add(GRACE_MINUTES, "minutes");
        const halfDayTime = shiftStart
          .clone()
          .add(HALF_DAY_CUTOFF_MINUTES, "minutes");

        const leaveType = leaveDateMap[dayStr];

        if (workedHours < HALF_DAY_THRESHOLD) {
          // Approved full-day leave still pays even if punch hours are short
          if (
            leaveType?.leavestatus == "approved" &&
            leaveType?.duration_type != "first_half" &&
            leaveType?.duration_type != "second_half"
          ) {
            fullDays++;
          } else if (
            leaveType?.leavestatus == "approved" &&
            (leaveType?.duration_type == "first_half" ||
              leaveType?.duration_type == "second_half")
          ) {
            halfDays++;
          } else {
            absentdaysArr.push({
              units: 1,
              date: dayStr,
              reason: "Late Attendance",
            });
            absentDays++;
          }
          continue;
        }

        if (checkIn.isAfter(halfDayTime)) {
          if (leaveType && leaveType.leavestatus == "approved") {
            // Approved leave covers the missing half, and the punch covers the
            // other half, so the day is fully paid. Same for a full-day leave.
            fullDays++;
          } else {
            absentdaysArr.push({
              units: 0.5,
              date: dayStr,
              reason: "late Attendance halfDays",
            });
            halfDays++;
          }
          // halfDays++;
        } else if (checkIn.diff(graceTime, "minutes") > 0) {
          lateDays++;
          if (graceLateCount < lateAllowanceMin) {
            graceLateCount++;
            fullDays++;
          } else {
            if (leaveType && leaveType.leavestatus == "approved") {
              // Approved half/full leave + a valid punch = full paid day
              fullDays++;
            } else {
              absentdaysArr.push({
                units: 0.5,
                date: dayStr,
                reason: "late attendance halfDays",
              });
              halfDays++;
            }
            // halfDays++;
          }
        } else {
          // Early checkout check
          const shiftEnd = (
            clockOnDate(dayStr, shift.endTime) ||
            moment(`${dayStr} ${shift.endTime}`, "YYYY-MM-DD HH:mm:ss")
          )
            .clone()
            .seconds(0)
            .milliseconds(0);
          // Handle overnight shift (end < start means next day)
          if (shiftEnd.isBefore(shiftStart)) shiftEnd.add(1, "day");

          if (checkOut.isBefore(shiftEnd)) {
            // Checkout before shift end
            // If leave is approved AND balance available → no deduction (full day)
            // Otherwise (no leave / not approved / no balance) → half day deduct
            if (leaveType && leaveType.leavestatus === "approved") {
              // Approved half/full leave covers the early checkout → full paid day
              fullDays++;
            } else {
              absentdaysArr.push({
                units: 0.5,
                date: dayStr,
                reason: "Early checkout - no approved leave",
              });
              halfDays++;
            }
          } else {
            fullDays++;
          }
        }
      }

      // Count leave days from post-balance map (approved + unpaid), not pre-adjust
      const totalLeaveDays = Object.values(leaveDateMap).reduce((acc, row) => {
        const type = row?.duration_type || "full";
        return acc + (type == "full" ? 1 : 0.5);
      }, 0);

      const bonusallowanceamount = await allowance.findOne({
        where: {
          employeeId: employeeId[i],
          branchId,
          status: "active",
          type: "is_special",
          [Op.and]: [
            { startDate: { [Op.lte]: endDate } }, // record starts before your range ends
            {
              [Op.or]: [
                { endDate: { [Op.gte]: startDate } }, // record ends after your range starts
                { endDate: null }, // OR no endDate (open-ended)
              ],
            },
          ],
        },
        raw: true,
        attributes: [[fn("SUM", col("finalAmount")), "totalBonus"]],
      });
      const bonusdedamount = await deductionS.findOne({
        where: {
          employeeId: employeeId[i],
          branchId,
          status: "active",
          type: "is_special",
          [Op.and]: [
            { startDate: { [Op.lte]: endDate } }, // record starts before your range ends
            {
              [Op.or]: [
                { endDate: { [Op.gte]: startDate } }, // record ends after your range starts
                { endDate: null }, // OR no endDate (open-ended)
              ],
            },
          ],
        },
        raw: true,
        attributes: [[fn("SUM", col("finalAmount")), "totalBonus"]],
      });
      let bonusamount =
        Number(bonusallowanceamount?.totalBonus) +
        Number(bonusdedamount?.totalBonus);

      // Allowed Leaves = available balance this month (remaining).
      // If remaining is 0 but entitlement exists, show entitlement - used.
      // Also add approved paid leave days already counted this month so UI
      // doesn't show 0 when Leave Taken > 0 from the same balance.
      const remainingSum = (leavebalance || []).reduce(
        (acc, b) => acc + Number(b.remainingLeaves ?? 0),
        0,
      );
      const entitlementSum = (leavebalance || []).reduce((acc, b) => {
        const assigned =
          Number(b.totalAssigned ?? 0) + Number(b.carryForwarded ?? 0);
        const used = Number(b.usedLeaves ?? 0);
        return acc + Math.max(0, assigned - used);
      }, 0);
      let allowedLeave = remainingSum > 0 ? remainingSum : entitlementSum;
      // If still 0 but approved leave was paid from balance this calc, show that
      if (allowedLeave === 0) {
        const paidFromBalance = (leaveRecords || [])
          .filter(
            (lv) =>
              lv.leavestatus === "approved" &&
              !lv.isSandwich &&
              !lv.isAbsentAnchor &&
              !lv.isRestrictedHolidayLeave &&
              !lv.compOffId,
          )
          .reduce((s, lv) => s + Number(lv.days || 0), 0);
        if (paidFromBalance > 0) allowedLeave = paidFromBalance;
      }

      // Paid day-units (full + half). Do this BEFORE mutating fullDays.
      const earnedUnits = Number(fullDays) + Number(halfDays) * 0.5;
      let basePay = Math.round(earnedUnits * perDaySalary);
      fullDays = earnedUnits;

      // Days after joining / before exit (for pro-rate + LOP only — not UI "Total Working Days")
      const employmentDays = Number(dynamicWorkingDays) || 0;
      // Only real LOP / unpaid absence inside employment window
      const attendanceLopDeduction = Math.round(
        Math.max(0, employmentDays - earnedUnits) * perDaySalary,
      );

      // UI Total Working Days = full calendar days in month (28/29/30/31)
      const TotalSalary = Math.round(totalDaysInMonth * perDaySalary);
      // Pro-rated pay for employment window (used by salary components)
      const proRatedSalary = Math.round(employmentDays * perDaySalary);

      const shiftName = await Shift.findOne({
        where: {
          shift: PersonalInfo?.shift_id,
        },
        raw: true,
      });

      data.push({
        employeeId: employeeId[i],
        employeeName: `${PersonalInfo?.firstName} ${PersonalInfo?.lastName}`,
        empCode: PersonalInfo?.empCode,
        month,
        year,
        fullDays,
        halfDays,
        lateDays,
        graceLateUsed: graceLateCount,
        absentDays,
        absentdaysArr,
        allowedLeave,
        bonusamount,
        leavebalance,
        empType: empTypeData?.duration_type,
        // Show full month day count in UI (e.g. 30/31)
        totalWorkingDays: totalDaysInMonth,
        // Actual payable days from joining→month end (pro-rate / LOP)
        employmentDays,
        TotalSalary: Math.round(TotalSalary),
        proRatedSalary,
        totalDaysInMonth,
        perDaySalary: Math.round(perDaySalary),
        totalLeaveDays,
        applysandwitchleave,
        basePay: basePay + bonusamount,
        // Leave Deduction = absent/LOP only (NOT pre-joining days)
        totalDeduction: attendanceLopDeduction,
        joiningDate: employee?.joiningDate || null,
        shift_id: shiftName?.id,
        shift_name: shiftName?.shift,
        designation_name: designationData?.name,
      });
    }
    if (data.length == 0) {
      return Helper.response(
        false,
        "Salary already generated for all selected employees",
        [],
        res,
        400,
      );
    }
    return Helper.response(true, "Record Found Successfully!", data, res, 200);
  } catch (error) {
    console.error("Attendance calculation error:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

// commented by 4may-2024 as this is not in use and also the logic is not correct as we are calculating attendance based on check-in and check-out time but we should calculate based on shift timings and also we are not considering the holidays and week offs
// exports.calculateAttendance = async (req, res) => {
//   let { employeeId, month, year } = req.body;
//   const tenantId = req.users && req.users.tenantId;
//   const branchId = req.users && req.users.branchId;

//   if (!branchId || branchId == "null") {
//     return Helper.response(false, "branchId is required!", {}, res, 200);
//   }

//   let leavebalance;
//   let data = [];
//   if (!tenantId || !employeeId) {
//     return Helper.response(
//       false,
//       "TenantId and employeeId required",
//       [],
//       res,
//       400,
//     );
//   }

//   try {
//     const empData = await empPersonal.findAll({
//       where: {
//         id: {
//           [Op.in]: employeeId,
//         },
//         branchId,
//       },
//       attributes: ["id", "shift_id", "joiningDate"],
//       raw: true,
//     });
//     if (!empData || empData.length == 0) {
//       return Helper.response(false, "Employee not found", [], res, 400);
//     }

//     const checkshift = await Shift.findAll({
//       where: {
//         tenantId,
//         branchId,
//         shift: {
//           [Op.ne]: empData.map((i) => i.shift_id).filter((s) => s != null)[0],
//         },
//       },
//       raw: true,
//     });
//     if (!checkshift) {
//       return Helper.response(false, "Create Shift First", [], res, 400);
//     }
//     // Attendance setting
//     const deduction = await attendanceSetting.findOne({
//       where: { tenantId, branchId },
//     });
//     const GRACE_MINUTES = deduction.graceMinutes;
//     const HALF_DAY_THRESHOLD = deduction.halfdayToAbsentMin; // hours
//     const HALF_DAY_CUTOFF_MINUTES = deduction.halfDayThreshold; // minutes
//     const lateAllowanceMin = deduction.lateAllowanceMin;

//     const employees = await bill.findAll({
//       where: {
//         employeeId: { [Op.in]: employeeId },
//         tenantId,
//         branchId,
//         month,
//         year,
//       },
//       raw: true,
//       attributes: ["employeeId"],
//     });

//     employeeId = employeeId.filter((item) => {
//       return !employees.some((emp) => emp.employeeId == item);
//     });
//     const attendanceEmployees = await attendance.findAll({
//       where: {
//         employeeId: { [Op.in]: employeeId },
//         month,
//         branchId,
//         year,
//         tenantId,
//       },
//       attributes: ["employeeId"],
//       raw: true,
//     });

//     const employeesWithAttendance = attendanceEmployees.map(
//       (emp) => emp.employeeId,
//     );

//     employeeId = employeeId.filter((id) =>
//       employeesWithAttendance.includes(id),
//     );

//     if (employeeId.length == 0) {
//       return Helper.response(
//         false,
//         "No attendance found for the selected month/year. Salary not generated.",
//         {},
//         res,
//         200,
//       );
//     }

//     // console.log("Proceeding salary generation for:", employeeId);
//     let absentdaysArr = [];
//     for (let i = 0; i < employeeId.length; i++) {
//       absentdaysArr = [];
//       let startDate = moment(
//         `${year}-${String(month).padStart(2, "0")}-01`,
//         "YYYY-MM-DD",
//       ).startOf("month");
//       let endDate = moment(startDate).endOf("month");
//       const employee = await empPersonal.findOne({
//         where: { id: employeeId[i], tenantId },
//         attributes: ["joiningDate", "exitDate"],
//         raw: true,
//       });
//       let newEnddate;
//       // Adjust end date based on exit date
//       if (employee?.exitDate) {
//         const exitMoment = moment(employee.exitDate);
//         // If exit is before month end, end at exit date
//         if (exitMoment.isBefore(endDate)) {
//           newEnddate = exitMoment.clone();
//         }
//       }

//       // Check if employee was active at all during this month
//       // if (startDate.isAfter(endDate)) {
//       //   console.log(`Skipping ${employeeId[i]} — not active in ${month}/${year}`);
//       //   continue;
//       // }

//       let effectiveStartDate = moment(startDate); // keep as Moment

//       if (employee && employee.joiningDate) {
//         const joiningMoment = moment(employee.joiningDate);

//         const sameMonth =
//           joiningMoment.month() == effectiveStartDate.month() &&
//           joiningMoment.year() == effectiveStartDate.year();

//         if (sameMonth && joiningMoment.isAfter(effectiveStartDate)) {
//           effectiveStartDate = joiningMoment.clone(); // keep as Moment
//           startDate = effectiveStartDate;
//         }
//       }
//       const CtcValue = await Basic.findOne({
//         where: {
//           tenantId,
//           branchId,
//           employeeId: employeeId[i],
//           dependent: "CTC",
//           status: "active",
//           startDate: {
//             [Op.lte]: effectiveStartDate,
//           },
//         },
//       });
//       if (!CtcValue) {
//         continue;
//         //  Helper.response(
//         //   false,
//         //   "Add Salary Component First",
//         //   [],
//         //   res,
//         //   400
//         // );
//       }
//       const PersonalInfo = await empPersonal.findOne({
//         where: {
//           id: employeeId[i],
//           branchId,
//         },
//       });
//       const empTypeData = await EmploymentType.findOne({
//         where: {
//           id: PersonalInfo?.empType,
//           status: "active",
//         },
//         raw: true,
//       });

//        const designationData=await Designation.findOne({
//           where:{
//             id:PersonalInfo?.designationId
//           },
//           raw:true
//         })

//       // Apply employment type rule on CTC
//       let totalCTC = CtcValue?.amount;

//       if (empTypeData?.duration_type == "half_paid") {
//         totalCTC = totalCTC / 2;
//       }
//       // const totalCTC = CtcValue?.amount;

//       const totalDaysInMonth = endDate.date();
//       const perMonthSalary = totalCTC / 12;
//       const perDaySalary = perMonthSalary / totalDaysInMonth;

//       // console.clear();
//       // Applied leaves are considered for sandwich detection; only approved
//       // leave is later treated as paid leave after balance adjustment.
//       let leaveRecords = await leave_application.findAll({
//         where: {
//           employeeId: employeeId[i],
//           branchId,
//           status: { [Op.in]: ["pending", "recommended", "approved"] },
//           [Op.or]: [
//             {
//               fromDate: {
//                 [Op.between]: [
//                   startDate.format("YYYY-MM-DD"),
//                   endDate.format("YYYY-MM-DD"),
//                 ],
//               },
//             },
//             {
//               toDate: {
//                 [Op.between]: [
//                   startDate.format("YYYY-MM-DD"),
//                   endDate.format("YYYY-MM-DD"),
//                 ],
//               },
//             },
//             {
//               fromDate: { [Op.lte]: startDate.format("YYYY-MM-DD") },
//               toDate: { [Op.gte]: endDate.format("YYYY-MM-DD") },
//             },
//           ],
//         },
//         raw: true,
//       });
//       const leaveTypeIds = [...new Set(leaveRecords.map((item) => item.leaveTypeId).filter(Boolean))];
//       const leaveTypeList = leaveTypeIds.length
//         ? await leaveMaster.findAll({
//             where: {
//               id: { [Op.in]: leaveTypeIds },
//               branchId,
//             },
//             attributes: ["id", "leaveName", "leaveCode"],
//             raw: true,
//           })
//         : [];
//       const leaveTypeMap = Object.fromEntries(
//         leaveTypeList.map((item) => [item.id, item]),
//       );
//       leaveRecords = leaveRecords.map((item) => {
//         const leaveTypeInfo = leaveTypeMap[item.leaveTypeId] || {};
//         const leaveName = String(leaveTypeInfo.leaveName || "").trim().toLowerCase();
//         const leaveCode = String(leaveTypeInfo.leaveCode || "").trim().toLowerCase();
//         const normalizedLeaveName = leaveName.replace(/\s+/g, " ");
//         return {
//           ...item,
//           leave_name: leaveTypeInfo.leaveName || null,
//           leave_code: leaveTypeInfo.leaveCode || null,
//           isRestrictedHolidayLeave:
//             normalizedLeaveName.includes("restricted") || leaveCode.startsWith("rh"),
//         };
//       });
//       leavebalance = await leave_balance.findAll({
//         where: {
//           employeeId: employeeId[i],
//           branchId,
//           tenantId,
//           year,
//           month,
//         },
//         raw: true,
//       });
//       leavebalance = await Promise.all(
//         leavebalance.map(async (item) => {
//           const leaveName = await leaveMaster.findOne({
//             where: {
//               id: item?.leaveTypeId,
//               branchId,
//             },
//           });
//           return {
//             ...item,
//             leave_name: leaveName?.leaveName,
//           };
//         }),
//       );

//       // Collect all holidays for tenant
//       const holidayList = await holiday.findAll({
//         where: {
//           tenantId,
//           branchId,
//           date: {
//             [Op.between]: [
//               startDate.format("YYYY-MM-DD"),
//               endDate.format("YYYY-MM-DD"),
//             ],
//           },
//         },
//         raw: true,
//       });
//       const holidayTypeIds = [...new Set(holidayList.map((item) => item.holiday_type).filter(Boolean))];
//       const holidayTypeList = holidayTypeIds.length
//         ? await HolidayType.findAll({
//             where: {
//               id: { [Op.in]: holidayTypeIds },
//               tenantId,
//               branchId,
//               status: "active",
//             },
//             attributes: ["id", "name"],
//             raw: true,
//           })
//         : [];
//       const holidayTypeMap = Object.fromEntries(
//         holidayTypeList.map((item) => [item.id, item.name]),
//       );
//       const holidayMap = Object.fromEntries(
//         holidayList.map((item) => {
//           const typeName = String(holidayTypeMap[item.holiday_type] || "").trim().toLowerCase();
//           return [
//             item.date,
//             {
//               ...item,
//               holiday_type_name: holidayTypeMap[item.holiday_type] || null,
//               isRestrictedHoliday: typeName === "restricted holiday",
//             },
//           ];
//         }),
//       );
//       leaveRecords = leaveRecords.map((item) => {
//         if (item.isRestrictedHolidayLeave) {
//           return item;
//         }
//         const fromDate = item.fromDate;
//         const toDate = item.toDate || item.fromDate;
//         const isSingleDayRestrictedHoliday =
//           fromDate &&
//           toDate &&
//           fromDate === toDate &&
//           holidayMap[fromDate]?.isRestrictedHoliday;
//         return {
//           ...item,
//           isRestrictedHolidayLeave: !!isSingleDayRestrictedHoliday,
//         };
//       });
//       const holidays = holidayList
//         .filter((item) => !holidayMap[item.date]?.isRestrictedHoliday)
//         .map((item) => item.date);

//       const shiftWeekOffDates = [];
//       for (let d = moment(startDate); d.isSameOrBefore(endDate); d.add(1, "days")) {

//         console.log(d.format("dddd"));
        
//         const shift = await Shift.findOne({
//           where: {
//             day_of_week: d.format("dddd"),
//             branchId,
//             // status: "active",
//             shift: PersonalInfo?.shift_id,
//             tenantId,
//           },
//           raw: true,
//         });
//         if (shift?.is_week_off) {
//           shiftWeekOffDates.push(d.format("YYYY-MM-DD"));
//         }
//       }
//       const sandwichNonWorkingDays = [...new Set([...holidays, ...shiftWeekOffDates])];

//       // Apply sandwich rule
//       let applysandwitchleave = Helper.applySandwichRule(
//         leaveRecords.filter((item) => !item.isRestrictedHolidayLeave),
//         sandwichNonWorkingDays,
//         startDate,
//         endDate,
//       );
//       applysandwitchleave = [
//         ...applysandwitchleave,
//         ...leaveRecords
//           .filter((item) => item.isRestrictedHolidayLeave)
//           .map((item) => ({
//             ...item,
//             leavestatus: item.status === "approved" ? "approved" : "unpaid",
//           })),
//       ];
//       const leaveDateMap1 = {};
//       for (const leave of applysandwitchleave) {
//         const leaveStart = moment(leave.fromDate);

//         // Handle case when toDate is null → treat as single-day leave
//         const leaveEnd = leave.toDate
//           ? moment(leave.toDate)
//           : moment(leave.fromDate);

//         for (
//           let d = moment(leaveStart);
//           d.isSameOrBefore(leaveEnd);
//           d.add(1, "days")
//         ) {
//           const dateKey = d.format("YYYY-MM-DD");
//           leaveDateMap1[dateKey] = leave.duration_type || "full"; // full, first_half, second_half
//         }
//       }

//       // Adjust leave records
//       const nonRestrictedLeaves = applysandwitchleave.filter(
//         (item) => !item.isRestrictedHolidayLeave,
//       );
//       const restrictedHolidayLeaves = applysandwitchleave
//         .filter((item) => item.isRestrictedHolidayLeave)
//         .map((item) => ({
//           ...item,
//           leavestatus: item.status === "approved" ? "approved" : "unpaid",
//         }));

//       // Comp-off leaves use comp_off balance, not regular leave_balance
//       const compOffLeaveIds = nonRestrictedLeaves
//         .filter((r) => r.compOffId)
//         .map((r) => r.compOffId);
//       const compOffRecords = compOffLeaveIds.length
//         ? await comp_off.findAll({
//             where: { id: { [Op.in]: compOffLeaveIds } },
//             raw: true,
//           })
//         : [];
//       const compOffMap = Object.fromEntries(
//         compOffRecords.map((r) => [r.id, r]),
//       );
//       const compOffLeaves = nonRestrictedLeaves
//         .filter((r) => r.compOffId)
//         .map((r) => {
//           const compOffRecord = compOffMap[r.compOffId];
//           const isValid =
//             compOffRecord &&
//             (compOffRecord.status === "used" ||
//               compOffRecord.status === "active");
//           return {
//             ...r,
//             leavestatus:
//               r.status === "approved" && isValid ? "approved" : "unpaid",
//             isCompOff: true,
//           };
//         });
//       const normalLeaves = nonRestrictedLeaves.filter((r) => !r.compOffId);

//       leaveRecords = [
//         ...Helper.adjustLeaveRecords(leavebalance, normalLeaves),
//         ...compOffLeaves,
//         ...restrictedHolidayLeaves,
//       ];

//       const leaveDateMap = {};
//       for (const leave of leaveRecords) {
//         const leaveStart = moment(leave.fromDate);

//         // Handle null toDate safely again
//         const leaveEnd = leave.toDate
//           ? moment(leave.toDate)
//           : moment(leave.fromDate);

//         for (
//           let d = moment(leaveStart);
//           d.isSameOrBefore(leaveEnd);
//           d.add(1, "days")
//         ) {
//           const dateKey = d.format("YYYY-MM-DD");
//           const existing = leaveDateMap[dateKey];
//           const newType = leave.duration_type || "full";

//           // If same date already has a half-day leave and new one is the other half
//           // → treat as full day (both halves covered = full day absent/deduct)
//           let resolvedType = newType;
//           if (existing) {
//             const prev = existing.duration_type;
//             if (
//               (prev === "first_half" && newType === "second_half") ||
//               (prev === "second_half" && newType === "first_half")
//             ) {
//               resolvedType = "full";
//             }
//           }

//           leaveDateMap[dateKey] = {
//             duration_type: resolvedType,
//             leavestatus: leave.leavestatus,
//             isRestrictedHolidayLeave: !!leave.isRestrictedHolidayLeave,
//             isSandwich: !!leave.isSandwich,
//             isCompOff: !!leave.isCompOff,
//           };
//         }
//       }

//       // Collect working days with shifts
//       const workingDays = [];
//       let dynamicWorkingDays = 0;

//       for (let d = moment(startDate); d <= endDate; d.add(1, "days")) {
//         const dayName = d.format("dddd");
//         const shift = await Shift.findOne({
//           where: {
//             day_of_week: dayName,
//             branchId,
//             status: "active",
//             shift: PersonalInfo?.shift_id,
//             tenantId,
//           },
//           raw: true,
//         });

//         workingDays.push({ date: d.clone(), shift });
//         dynamicWorkingDays++;
//       }

//       let fullDays = 0;
//       let halfDays = 0;
//       let lateDays = 0;
//       let graceLateCount = 0;
//       let absentDays = 0;

//       for (let entry of workingDays) {
//         const date = entry.date;
//         const shift = entry.shift;
//         const dayStr = date.format("YYYY-MM-DD");

//         const startOfDayUTC = `${dayStr} 00:00:00`;
//         const endOfDayUTC = `${dayStr} 23:59:59`;
//         if (new Date(newEnddate) < new Date(date)) {
//           absentdaysArr.push({
//             date: dayStr,
//             reason: "Left Employee",
//           });
//           absentDays++;
//           continue;
//         }
//         if (!shift || shift.is_week_off) {
//           const sandwichLeave = leaveDateMap[dayStr];
//           if (sandwichLeave?.isSandwich && sandwichLeave?.leavestatus === "unpaid") {
//             absentdaysArr.push({ date: dayStr, reason: "Sandwich leave unpaid" });
//             absentDays++;
//           } else {
//             fullDays++;
//           }
//           continue;
//         }
//         const getMonthlyAttendance = await attendance.findAll({
//           where: {
//             employeeId: employeeId[i],
//             tenantId,
//             branchId,
//             month,
//             year,
//           },
//           raw: true,
//         });
//         if (getMonthlyAttendance && getMonthlyAttendance.length > 0) {
//           if (!shift || shift.is_week_off) {
//             fullDays++;
//             continue;
//           }
//         }
//         // else if(getMonthlyAttendance.length == 0)
//         //   {
//         //         absentDays++;
//         //     continue;
//         // }
        
       

//         const attendances = await attendance.findOne({
//           where: {
//             employeeId: employeeId[i],
//             branchId,
//             check_in_time: {
//               [Op.between]: [startOfDayUTC, endOfDayUTC],
//             },
//           },
//           raw: true,
//         });
//         // console.log(attendances,"attendance data")
//         // console.log(startOfDayUTC,endOfDayUTC)
//         if (
//           !attendances ||
//           !attendances.check_in_time ||
//           !attendances.check_out_time
//         ) {
//           const leaveType = leaveDateMap[dayStr];
//           const holidaydata = holidayMap[dayStr];

//           // if(holidaydata){
//           //   fullDays++
//           // }

//           // else
//           if (
//             holidaydata?.isRestrictedHoliday &&
//             leaveType?.isRestrictedHolidayLeave &&
//             leaveType?.leavestatus == "approved"
//           ) {
//             fullDays++;
//           } else if (leaveType?.leavestatus == "approved") {
//             if (
//               leaveType?.duration_type == "first_half" ||
//               leaveType?.duration_type == "second_half"
//             ) {
//               fullDays++;
//             } else {
//               fullDays++;
//             }
//           } else if (
//             leaveType?.duration_type == "full" &&
//             leaveType?.leavestatus == "unpaid"
//           ) {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "Leave Not Available",
//             });
//             absentDays++;
//           } else if (
//             leaveType?.duration_type == "first_half" ||
//             leaveType?.duration_type == "second_half"
//           ) {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "halfDays applied",
//             });
//             halfDays++;
//           }
//           //  else if (
//           //   getMonthlyAttendance &&
//           //   getMonthlyAttendance.length > 0
//           // ) {

//           //   fullDays++;
//           // }
//           else if (holidaydata && !holidaydata.isRestrictedHoliday) {
//             fullDays++;
//           } else if (leaveType?.duration_type == "half_full") {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "halfDays applied",
//             });
//             halfDays++;
//           } else if (leaveType?.leavestatus == "approved") {
//             fullDays++;
//           } else {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "Attendance and Leave not available",
//             });
//             // console.log("absentdayasss");
//             absentDays++;
//           }
//           continue;
//         }

//         // const shiftStart = moment(
//         //   `${dayStr} ${shift.startTime}`,
//         //   "YYYY-MM-DD HH:mm:ss"
//         // );
//         const shiftStart = moment(
//           `${dayStr} ${shift.startTime}`,
//           "YYYY-MM-DD HH:mm:ss",
//         )
//           .seconds(0)
//           .milliseconds(0);

//         const checkIn = moment(attendances.check_in_time)
//           .seconds(0)
//           .milliseconds(0);
//         // const checkIn = moment(attendances.check_in_time);
//         const checkOut = moment(attendances.check_out_time);

//         const workedHours = moment.duration(checkOut.diff(checkIn)).asHours();
//         const graceTime = shiftStart.clone().add(GRACE_MINUTES, "minutes");
//         const halfDayTime = shiftStart
//           .clone()
//           .add(HALF_DAY_CUTOFF_MINUTES, "minutes");

//         if (workedHours < HALF_DAY_THRESHOLD) {
//           absentdaysArr.push({
//             date: dayStr,
//             reason: "Late Attendance",
//           });
//           absentDays++;
//           continue;
//         }
//         const leaveType = leaveDateMap[dayStr];

//         if (checkIn.isAfter(halfDayTime)) {
//           if (leaveType && leaveType.leavestatus == "approved") {
//             fullDays++;
//           } else {
//             absentdaysArr.push({
//               date: dayStr,
//               reason: "late Attendance halfDays",
//             });
//             halfDays++;
//           }
//           // halfDays++;
//         } else if (checkIn.isAfter(graceTime)) {
//           lateDays++;
//           if (graceLateCount < lateAllowanceMin) {
//             graceLateCount++;
//             fullDays++;
//           } else {
//             if (leaveType && leaveType.leavestatus == "approved") {
//               fullDays++;
//             } else {
//               absentdaysArr.push({
//                 date: dayStr,
//                 reason: "late attendance halfDays",
//               });
//               halfDays++;
//             }
//             // halfDays++;
//           }
//         } else {
//           // if (workedHours < parseFloat(shift.workingHours)) {
//           //   halfDays++;
//           // } else {
//           //   fullDays++;
//           // }
//           fullDays++;
//           //console.log("Full day for", halfDays,"Worked Hours:", workedHours,"Working Hours:",shift.workingHours);
//         }
//       }

//       const totalLeaveDays = Object.values(leaveDateMap1).reduce(
//         (acc, type) => {
//           return acc + (type == "full" ? 1 : 0.5);
//         },
//         0,
//       );

//       const bonusallowanceamount = await allowance.findOne({
//         where: {
//           employeeId: employeeId[i],
//           branchId,
//           status: "active",
//           type: "is_special",
//           [Op.and]: [
//             { startDate: { [Op.lte]: endDate } }, // record starts before your range ends
//             {
//               [Op.or]: [
//                 { endDate: { [Op.gte]: startDate } }, // record ends after your range starts
//                 { endDate: null }, // OR no endDate (open-ended)
//               ],
//             },
//           ],
//         },
//         raw: true,
//         attributes: [[fn("SUM", col("finalAmount")), "totalBonus"]],
//       });
//       const bonusdedamount = await deductionS.findOne({
//         where: {
//           employeeId: employeeId[i],
//           branchId,
//           status: "active",
//           type: "is_special",
//           [Op.and]: [
//             { startDate: { [Op.lte]: endDate } }, // record starts before your range ends
//             {
//               [Op.or]: [
//                 { endDate: { [Op.gte]: startDate } }, // record ends after your range starts
//                 { endDate: null }, // OR no endDate (open-ended)
//               ],
//             },
//           ],
//         },
//         raw: true,
//         attributes: [[fn("SUM", col("finalAmount")), "totalBonus"]],
//       });
//       let bonusamount =
//         Number(bonusallowanceamount?.totalBonus) +
//         Number(bonusdedamount?.totalBonus);

//       const allowedLeave = leavebalance.reduce((acc, remainingLeaves) => {
//         return acc + Number(remainingLeaves.remainingLeaves);
//       }, 0);

//       // let basePay = (
//       //   fullDays * perDaySalary +
//       //   halfDays * perDaySalary * 0.5
//       // ).toFixed(2);
//       let basePay = fullDays * perDaySalary + halfDays * perDaySalary * 0.5;
//       basePay = Math.round(basePay);
//       fullDays = fullDays + halfDays * 0.5;

//       const TotalSalary = totalDaysInMonth * perDaySalary;

//       const shiftName = await Shift.findOne({
//         where: {
//           shift: PersonalInfo?.shift_id,
//         },
//         raw: true,
//       });

//       data.push({
//         employeeId: employeeId[i],
//         employeeName: `${PersonalInfo?.firstName} ${PersonalInfo?.lastName}`,
//         empCode: PersonalInfo?.empCode,
//         month,
//         year,
//         fullDays,
//         halfDays,
//         lateDays,
//         graceLateUsed: graceLateCount,
//         absentDays,
//         absentdaysArr,
//         allowedLeave,
//         bonusamount,
//         leavebalance,
//         empType: empTypeData?.duration_type,
//         totalWorkingDays: dynamicWorkingDays,
//         TotalSalary: Math.round(TotalSalary),
//         totalDaysInMonth,
//         perDaySalary: Math.round(perDaySalary),
//         totalLeaveDays,
//         applysandwitchleave,
//         basePay: basePay + bonusamount,
//         totalDeduction: Math.round(perMonthSalary - basePay),
//         shift_id: shiftName?.id,
//         shift_name: shiftName?.shift,
//         designation_name: designationData?.name,
//       });
//     }
//     if (data.length == 0) {
//       return Helper.response(
//         false,
//         "Salary already generated for all selected employees",
//         [],
//         res,
//         400,
//       );
//     }
//     return Helper.response(true, "Record Found Successfully!", data, res, 200);
//   } catch (error) {
//     console.error("Attendance calculation error:", error);
//     return Helper.response(false, error?.message, [], res, 500);
//   }
// };

// =====================================================================
// SALARY DEDUCTION BREAKDOWN (read-only)
// Generated Salary List → click "Monthly Deduction" → date-wise breakdown.
//  • Saved figures (bill_info DED rows) are the truth for the salary that was paid.
//  • Date-wise rows come from the SAME attendance engine used to generate salary
//    (calculateAttendance → absentdaysArr with units), run read-only.
//  • Leave + regularization records of the month are attached as source records.
// Nothing is written to the database.
// =====================================================================
const AttendanceRegularizationForBreakdown = require("../../models/attendance_regularization");

/** Run calculateAttendance for one employee without the HTTP layer (read-only). */
const runAttendanceCalcForBreakdown = (users, employeeId, month, year) =>
  new Promise((resolve) => {
    const fakeReq = { users, body: { employeeId: [employeeId], month, year }, __includeGenerated: true };
    let code = 200;
    const fakeRes = {
      status(c) {
        code = c;
        return this;
      },
      json(payload) {
        resolve({ code, payload });
        return this;
      },
      send(payload) {
        resolve({ code, payload });
        return this;
      },
    };
    Promise.resolve(exports.calculateAttendance(fakeReq, fakeRes)).catch((err) =>
      resolve({ code: 500, payload: { status: false, message: err?.message } }),
    );
  });

/** Map an attendance-engine reason to a category shown in the breakdown. */
const classifyDeductionReason = (reason) => {
  const r = String(reason || "").toLowerCase();
  if (r === "left employee") return { category: "exit", label: "Not employed (after exit)" };
  if (r.includes("sandwich")) return { category: "leave", label: "Sandwich leave (unpaid / LOP)" };
  if (r.startsWith("leave ")) {
    if (r.includes("pending")) return { category: "leave", label: "Leave pending approval (LOP)" };
    if (r.includes("rejected")) return { category: "leave", label: "Leave rejected (LOP)" };
    return { category: "leave", label: "Unpaid leave / no balance (LOP)" };
  }
  if (r.includes("late")) return { category: "late", label: "Late attendance" };
  if (r.includes("early checkout")) return { category: "halfday", label: "Early checkout" };
  if (r.includes("punch out missing")) return { category: "halfday", label: "Punch-out missing" };
  if (r.includes("halfdays")) return { category: "halfday", label: "Half day" };
  if (r.includes("invalid attendance")) return { category: "absent", label: "Invalid punch" };
  return { category: "absent", label: "Absent" };
};

exports.salaryDeductionBreakdown = async (req, res) => {
  try {
    const tenantId = req.users?.tenantId;
    const branchId = req.users?.branchId;
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    const { employeeId, month, year, bill_id, preview } = req.body || {};
    // preview = Generate Salary → Salary List (before the salary is saved): no bill needed,
    // date-wise rows come straight from the attendance engine. Without `preview` the API
    // behaves exactly as before (bill required).
    const isPreview = preview === true || preview === "true";
    if (!tenantId || !employeeId || !month || !year) {
      return Helper.response(false, "employeeId, month and year are required", {}, res, 400);
    }

    // ---------- Saved salary (the bill that was generated) ----------
    const billRow = await bill.findOne({
      where: {
        tenantId,
        branchId,
        employeeId,
        month,
        year,
        status: "active",
        ...(bill_id ? { bill_id } : {}),
      },
      raw: true,
      order: [["createdAt", "desc"]],
    });
    if (!billRow && !isPreview) {
      return Helper.response(false, "Salary is not generated for this employee and month", {}, res, 200);
    }

    const dedRows = billRow
      ? await bill_info.findAll({
          where: { tenantId, branchId, bill_id: billRow.bill_id, month, year, pay_code: "DED" },
          raw: true,
        })
      : [];
    const compIds = [...new Set(dedRows.map((r) => r.pay_component_id).filter(Boolean))];
    const comps = compIds.length
      ? await deductionS.findAll({ where: { tenantId, branchId, id: { [Op.in]: compIds } }, raw: true })
      : [];
    const compById = Object.fromEntries(comps.map((c) => [c.id, c]));

    const savedComponents = dedRows.map((r) => {
      const name = compById[r.pay_component_id]?.name || "Deduction";
      return {
        id: r.id,
        componentId: r.pay_component_id,
        name,
        amount: Math.round(Number(r.amount || 0) * 100) / 100,
        isEmployer: /employer/i.test(name),
        kind: /^leave deduction$/i.test(name) ? "attendance" : /^penalty$/i.test(name) ? "penalty" : "other",
      };
    });
    const employeeSide = savedComponents.filter((c) => !c.isEmployer);
    const savedLeaveDeduction = employeeSide.filter((c) => c.kind === "attendance").reduce((s, c) => s + c.amount, 0);
    const savedPenalty = employeeSide.filter((c) => c.kind === "penalty").reduce((s, c) => s + c.amount, 0);
    const savedOther = employeeSide.filter((c) => c.kind === "other");
    const savedTotal = employeeSide.reduce((s, c) => s + c.amount, 0);
    const employerTotal = savedComponents.filter((c) => c.isEmployer).reduce((s, c) => s + c.amount, 0);

    // ---------- Date-wise rows from the salary attendance engine ----------
    let calc = null;
    let calcMessage = null;
    const calcRes = await runAttendanceCalcForBreakdown(req.users, employeeId, Number(month), Number(year));
    if (calcRes?.payload?.status === true && Array.isArray(calcRes.payload.data) && calcRes.payload.data.length) {
      calc = calcRes.payload.data[0];
    } else {
      calcMessage = calcRes?.payload?.message || "Attendance details could not be calculated";
    }

    // Exact per-day rate the engine used: its LOP = round(lopUnits × exactPerDay), while the
    // perDaySalary it returns is rounded — derive the exact rate so date-wise rows add up exactly.
    const calcLopUnits = calc ? Math.max(0, Number(calc.employmentDays || 0) - Number(calc.fullDays || 0)) : 0;
    const exactPerDay =
      calc && calcLopUnits > 0 && Number(calc.totalDeduction) > 0
        ? Number(calc.totalDeduction) / calcLopUnits
        : Number(calc?.perDaySalary || 0);
    const perDay = Math.round(exactPerDay * 100) / 100;
    const monthStart = moment(`${year}-${String(month).padStart(2, "0")}-01`, "YYYY-MM-DD");
    const monthStartStr = monthStart.format("YYYY-MM-DD");
    const monthEndStr = monthStart.clone().endOf("month").format("YYYY-MM-DD");

    // Regularization requests of the month (all statuses) — source records
    const regRows = await AttendanceRegularizationForBreakdown.findAll({
      where: { tenantId, branchId, employeeId, attendanceDate: { [Op.between]: [monthStartStr, monthEndStr] } },
      attributes: ["id", "attendanceDate", "inTimeRequested", "outTimeRequested", "reason", "status", "createdAt"],
      order: [["createdAt", "ASC"]],
      raw: true,
    });
    const regByDate = {};
    regRows.forEach((r) => {
      regByDate[String(r.attendanceDate).slice(0, 10)] = r;
    });

    // Leave applications overlapping the month — source records
    const leaveRows = await leave_application.findAll({
      where: {
        tenantId,
        branchId,
        employeeId,
        status: { [Op.ne]: "self_declined" },
        fromDate: { [Op.lte]: monthEndStr },
        toDate: { [Op.gte]: monthStartStr },
      },
      raw: true,
    });
    const leaveTypeIds = [...new Set(leaveRows.map((l) => l.leaveTypeId).filter(Boolean))];
    const leaveTypes = leaveTypeIds.length
      ? await leaveMaster.findAll({ where: { id: { [Op.in]: leaveTypeIds } }, raw: true })
      : [];
    const leaveTypeName = Object.fromEntries(leaveTypes.map((l) => [l.id, l.leaveName]));
    const leaveByDate = {};
    leaveRows.forEach((l) => {
      let d = moment(l.fromDate).startOf("day");
      const to = moment(l.toDate).startOf("day");
      while (d.isSameOrBefore(to)) {
        const key = d.format("YYYY-MM-DD");
        if (key >= monthStartStr && key <= monthEndStr) leaveByDate[key] = l;
        d.add(1, "day");
      }
    });

    // Attendance rows of the month — exact source record for every date
    const attRows = await attendance.findAll({
      where: {
        tenantId,
        branchId,
        employeeId,
        [Op.or]: [
          { date: { [Op.between]: [monthStartStr, monthEndStr] } },
          { month: Number(month), year: Number(year) },
        ],
      },
      attributes: ["id", "date", "check_in_time", "check_out_time", "is_present"],
      raw: true,
    });
    const attByDate = {};
    attRows.forEach((a) => {
      const key = a.date
        ? String(a.date).slice(0, 10)
        : a.check_in_time && !/^(WEEK_OFF|WO)$/i.test(String(a.check_in_time))
          ? moment(a.check_in_time).format("YYYY-MM-DD")
          : null;
      if (key && key >= monthStartStr && key <= monthEndStr) attByDate[key] = a;
    });
    const punchTime = (v) => {
      if (!v || /^(WEEK_OFF|WO)$/i.test(String(v))) return null;
      const m = moment(v, ["YYYY-MM-DD HH:mm:ss", "YYYY-MM-DD HH:mm", moment.ISO_8601]);
      return m.isValid() ? m.format("HH:mm") : null;
    };

    // One row per date (the engine never deducts the same date twice); keep first.
    const seen = new Set();
    const items = [];
    for (const row of calc?.absentdaysArr || []) {
      const date = String(row.date || "").slice(0, 10);
      if (!date || seen.has(date)) continue;
      seen.add(date);
      const { category, label } = classifyDeductionReason(row.reason);
      const units = category === "exit" ? 0 : Number(row.units || 0);
      const amount = Math.round(units * exactPerDay * 100) / 100;
      const leave = leaveByDate[date] || null;
      const reg = regByDate[date] || null;
      const att = attByDate[date] || null;
      items.push({
        date,
        day: moment(date).format("dddd"),
        category,
        type: label,
        reason: row.reason,
        units,
        amount,
        calculation:
          category === "exit"
            ? "Not deducted — salary is pro-rated to the employment period"
            : `${units} day × ₹${perDay} per day`,
        source: leave
          ? {
              type: "leave",
              id: leave.id,
              status: leave.status,
              leaveType: leaveTypeName[leave.leaveTypeId] || "Leave",
              duration: leave.duration_type,
              fromDate: leave.fromDate ? String(leave.fromDate).slice(0, 10) : null,
              toDate: leave.toDate ? String(leave.toDate).slice(0, 10) : null,
              days: leave.days ?? null,
              reason: leave.reason || leave.leave_reason || null,
            }
          : { type: "attendance" },
        // Exact attendance record of the date (null = no punch / no row)
        attendance: att
          ? { id: att.id, checkIn: punchTime(att.check_in_time), checkOut: punchTime(att.check_out_time), isPresent: !!att.is_present }
          : null,
        regularization: reg
          ? { id: reg.id, status: reg.status, inTimeRequested: reg.inTimeRequested, outTimeRequested: reg.outTimeRequested, reason: reg.reason }
          : null,
      });
    }
    items.sort((a, b) => a.date.localeCompare(b.date));

    // Make the date-wise rows add up exactly to the engine's rounded LOP figure
    // (put the paisa rounding on the last deducted row).
    if (calc && Number(calc.totalDeduction) > 0) {
      const deducted = items.filter((i) => i.units > 0);
      const unitsSum = deducted.reduce((s, r) => s + r.units, 0);
      if (deducted.length && Math.abs(unitsSum - calcLopUnits) < 1e-9) {
        const sumNow = deducted.reduce((s, r) => s + r.amount, 0);
        const diff = Math.round((Number(calc.totalDeduction) - sumNow) * 100) / 100;
        if (diff !== 0 && Math.abs(diff) < deducted.length) {
          const last = deducted[deducted.length - 1];
          last.amount = Math.round((last.amount + diff) * 100) / 100;
        }
      }
    }

    // Category totals (date-wise) + saved penalty / other components
    const catDefs = [
      ["absent", "Absent"],
      ["halfday", "Half day"],
      ["late", "Late attendance"],
      ["leave", "Leave (unpaid / LOP)"],
      ["exit", "Not employed (after exit)"],
    ];
    const categories = catDefs
      .map(([key, label]) => {
        const rows = items.filter((i) => i.category === key);
        return {
          key,
          label,
          count: rows.length,
          units: rows.reduce((s, r) => s + r.units, 0),
          amount: Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100,
        };
      })
      .filter((c) => c.count > 0);
    const dateWiseTotal = Math.round(items.reduce((s, r) => s + r.amount, 0) * 100) / 100;

    // Leave balance of this month per leave type (read-only):
    // opening = carry forward + credit of the month; used/pending = leave days inside this month.
    const balanceRows = await leave_balance.findAll({
      where: { tenantId, employeeId, month: Number(month), year: Number(year) },
      raw: true,
    });
    const balanceTypeIds = [...new Set(balanceRows.map((b) => b.leaveTypeId).filter(Boolean))]
      .filter((id) => !leaveTypeName[id]);
    if (balanceTypeIds.length) {
      const extraTypes = await leaveMaster.findAll({ where: { id: { [Op.in]: balanceTypeIds } }, raw: true });
      extraTypes.forEach((l) => { leaveTypeName[l.id] = l.leaveName; });
    }
    const monthLeaveDays = (l) => {
      const from = moment(l.fromDate).startOf("day");
      const to = moment(l.toDate).startOf("day");
      const insideMonth = from.format("YYYY-MM-DD") >= monthStartStr && to.format("YYYY-MM-DD") <= monthEndStr;
      if (insideMonth && l.days != null && l.days !== "") return Number(l.days) || 0;
      const dt = String(l.duration_type || "full").toLowerCase();
      const unit = dt.includes("half") ? 0.5 : dt === "short_leave" ? 0 : 1;
      let count = 0;
      for (const d = from.clone(); d.isSameOrBefore(to); d.add(1, "day")) {
        const key = d.format("YYYY-MM-DD");
        if (key >= monthStartStr && key <= monthEndStr) count += unit;
      }
      return count;
    };
    const usageByType = {};
    leaveRows.forEach((l) => {
      if (!l.leaveTypeId) return;
      const st = String(l.status || "").toLowerCase();
      const u = (usageByType[l.leaveTypeId] = usageByType[l.leaveTypeId] || { approved: 0, pending: 0 });
      if (st === "approved") u.approved += monthLeaveDays(l);
      else if (st === "pending" || st === "recommended" || st === "escalate") u.pending += monthLeaveDays(l);
    });
    const round1 = (n) => Math.round(Number(n || 0) * 10) / 10;
    const leaveBalances = [...new Set([...balanceRows.map((b) => b.leaveTypeId), ...Object.keys(usageByType)])]
      .filter(Boolean)
      .map((typeId) => {
        const b = balanceRows.find((r) => r.leaveTypeId === typeId) || null;
        const u = usageByType[typeId] || { approved: 0, pending: 0 };
        const opening = b ? round1(Number(b.carryForwarded || 0) + Number(b.totalAssigned || 0)) : null;
        return {
          leaveTypeId: typeId,
          leaveType: leaveTypeName[typeId] || "Leave",
          carryForwarded: b ? round1(b.carryForwarded) : null,
          credit: b ? round1(b.totalAssigned) : null,
          opening,
          approvedThisMonth: round1(u.approved),
          pendingThisMonth: round1(u.pending),
          available: opening == null ? null : Math.max(0, round1(opening - u.approved)),
        };
      })
      .sort((x, y) => String(x.leaveType).localeCompare(String(y.leaveType)));

    // Paid leaves (approved, not deducted) — shown for completeness, amount 0
    const deductedDates = new Set(items.map((i) => i.date));
    const paidLeaves = Object.entries(leaveByDate)
      .filter(([date, l]) => l.status === "approved" && !deductedDates.has(date))
      .map(([date, l]) => ({
        date,
        day: moment(date).format("dddd"),
        leaveType: leaveTypeName[l.leaveTypeId] || "Leave",
        duration: l.duration_type,
        status: l.status,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // Reconciliation: date-wise (current data) vs the saved Leave Deduction
    const difference = billRow
      ? Math.round((savedLeaveDeduction - dateWiseTotal) * 100) / 100
      : Math.round((Number(calc?.totalDeduction || 0) - dateWiseTotal) * 100) / 100;
    const notes = [];
    if (!calc) notes.push(calcMessage);
    if (calc && billRow && Math.abs(difference) >= 1) {
      notes.push(
        `Saved Leave Deduction is ₹${savedLeaveDeduction}; the date-wise rows add up to ₹${dateWiseTotal} with today's attendance/leave data. ` +
          "The difference usually means attendance, leave or regularization changed after the salary was generated (revert and regenerate to apply).",
      );
    }

    return Helper.response(
      true,
      "Deduction breakdown",
      {
        employeeId,
        month: Number(month),
        year: Number(year),
        bill_id: billRow ? billRow.bill_id : null,
        preview: !billRow,
        // Salary already saved for this month → changes need revert + regenerate (existing rule)
        alreadyGenerated: !!billRow,
        summary: {
          perDaySalary: perDay,
          employmentDays: calc?.employmentDays ?? null,
          paidUnits: calc?.fullDays ?? null,
          lopUnits: calc ? calcLopUnits : null,
          recalculatedLeaveDeduction: calc ? Number(calc.totalDeduction || 0) : null,
          lateDays: calc?.lateDays ?? null,
          graceLateUsed: calc?.graceLateUsed ?? null,
          savedLeaveDeduction: Math.round(savedLeaveDeduction * 100) / 100,
          savedPenalty: Math.round(savedPenalty * 100) / 100,
          savedTotalDeduction: Math.round(savedTotal * 100) / 100,
          employerContribution: Math.round(employerTotal * 100) / 100,
          dateWiseTotal,
          difference,
          netPay: billRow ? Math.round(Number(billRow.net_amount || 0)) : null,
        },
        categories,
        items,
        savedComponents: employeeSide,
        otherComponents: savedOther,
        employerComponents: savedComponents.filter((c) => c.isEmployer),
        paidLeaves,
        leaveBalances,
        regularizations: regRows.map((r) => ({
          id: r.id,
          date: String(r.attendanceDate).slice(0, 10),
          status: r.status,
          inTimeRequested: r.inTimeRequested,
          outTimeRequested: r.outTimeRequested,
          reason: r.reason,
          affectsDeduction: deductedDates.has(String(r.attendanceDate).slice(0, 10)),
        })),
        notes,
      },
      res,
      200,
    );
  } catch (error) {
    console.error("salaryDeductionBreakdown", error);
    return Helper.response(false, error?.message || "Could not build deduction breakdown", {}, res, 500);
  }
};
