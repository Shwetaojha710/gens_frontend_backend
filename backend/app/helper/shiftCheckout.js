const moment = require("moment");
const empPersonal = require("../models/empPersonal");
const Shift = require("../models/shift");

const OVERNIGHT_SHIFT_NAMES = new Set(["night", "afternoon"]);

function clockMinutes(raw) {
  if (raw == null || raw === "" || raw === "--") return null;
  const s = String(raw).trim();
  if (s === "WEEK_OFF" || s === "WO") return null;
  const m = s.match(/(?:^|\s|T)(\d{1,2}):(\d{2})(?::\d{2})?(?:\.\d+)?\s*([AaPp][Mm])?/);
  if (!m) return null;
  let h = Number(m[1]);
  const ampm = m[3] && m[3].toLowerCase();
  if (ampm === "pm" && h < 12) h += 12;
  if (ampm === "am" && h === 12) h = 0;
  if (h > 23 || Number(m[2]) > 59) return null;
  return h * 60 + Number(m[2]);
}

function datePart(raw) {
  const m = String(raw || "").trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

function timePart(raw) {
  const s = String(raw).trim();
  const m = s.match(/(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:\s*[AaPp][Mm])?)/);
  if (!m) return null;
  let t = m[1];
  const ampm = t.match(/\s*([AaPp][Mm])$/);
  if (ampm) {
    const mins = clockMinutes(t);
    if (mins == null) return null;
    const h = String(Math.floor(mins / 60)).padStart(2, "0");
    const mm = String(mins % 60).padStart(2, "0");
    const sec = t.match(/:\d{2}:(\d{2})/);
    return `${h}:${mm}:${sec ? sec[1] : "00"}`;
  }
  if (/^\d{1,2}:\d{2}$/.test(t)) {
    const [h, mm] = t.split(":");
    return `${h.padStart(2, "0")}:${mm}:00`;
  }
  if (/^\d{1,2}:\d{2}:\d{2}/.test(t)) {
    const [h, mm, ss] = t.split(":");
    return `${h.padStart(2, "0")}:${mm}:${ss.slice(0, 2)}`;
  }
  return t;
}

/**
 * Night / Afternoon checkout that falls after midnight belongs to the next
 * calendar date, on the attendance row of the day the shift started.
 * Day and General shifts are returned unchanged.
 */
async function alignShiftCheckout({
  employeeId,
  tenantId,
  branchId,
  date,
  checkIn,
  checkOut,
  shiftName,
}) {
  if (!checkOut || checkOut === "--" || !employeeId || !date) return checkOut;

  const attendanceDate = moment(date).format("YYYY-MM-DD");
  if (!moment(attendanceDate, "YYYY-MM-DD", true).isValid()) return checkOut;

  const outDate = datePart(checkOut);
  // Already stored on a later date: keep that date.
  if (outDate && outDate > attendanceDate) return checkOut;

  let shift = shiftName;
  if (!shift) {
    const emp = await empPersonal.findOne({
      where: { id: employeeId, tenantId },
      attributes: ["shift_id", "branchId"],
      raw: true,
    });
    shift = emp?.shift_id;
    if (!branchId) branchId = emp?.branchId;
  }
  const shiftKey = String(shift || "").trim().toLowerCase();
  // Day and General stay on the attendance date. Night and Afternoon keep the
  // existing next-day checkout rule. Any other shift name follows its timings.
  if (shiftKey === "day" || shiftKey === "general") {
    return checkOut;
  }
  if (!OVERNIGHT_SHIFT_NAMES.has(shiftKey)) {
    const dayName = moment(attendanceDate, "YYYY-MM-DD").format("dddd");
    const rows = await Shift.findAll({
      where: {
        tenantId,
        ...(branchId ? { branchId } : {}),
        shift,
      },
      attributes: ["day_of_week", "startTime", "endTime", "is_week_off"],
      raw: true,
    });
    const working = rows.filter((row) => !row.is_week_off);
    const shiftRow =
      working.find((row) => row.day_of_week === dayName) || working[0];
    const startMin = clockMinutes(shiftRow?.startTime);
    const endMin = clockMinutes(shiftRow?.endTime);
    if (startMin == null || endMin == null || endMin > startMin) {
      return checkOut;
    }
  }

  const outMin = clockMinutes(checkOut);
  if (outMin == null) return checkOut;

  const inMin = clockMinutes(checkIn);
  let crossesMidnight = inMin != null && outMin <= inMin;

  if (inMin == null) {
    const dayName = moment(attendanceDate, "YYYY-MM-DD").format("dddd");
    const rows = await Shift.findAll({
      where: {
        tenantId,
        ...(branchId ? { branchId } : {}),
        shift,
      },
      attributes: ["day_of_week", "startTime", "endTime", "is_week_off"],
      raw: true,
    });
    const working = rows.filter((row) => !row.is_week_off);
    const shiftRow =
      working.find((row) => row.day_of_week === dayName) || working[0];
    if (shiftRow) {
      const startMin = clockMinutes(shiftRow.startTime);
      const endMin = clockMinutes(shiftRow.endTime);
      const overnight = startMin != null && endMin != null && endMin <= startMin;
      // Checkout in the early morning, before the overnight shift starts.
      crossesMidnight = overnight && startMin != null && outMin < startMin;
    }
  }

  if (!crossesMidnight) return checkOut;

  const clock = timePart(checkOut);
  if (!clock) return checkOut;
  const nextDate = moment(attendanceDate, "YYYY-MM-DD").add(1, "day").format("YYYY-MM-DD");
  return `${nextDate} ${clock}`;
}

module.exports = { alignShiftCheckout };
