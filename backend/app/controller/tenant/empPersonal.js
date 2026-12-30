const empPersonal = require("../../models/empPersonal");
const Helper = require("../../helper/helper");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const EmploymentType = require("../../models/employmentType");
const Prefix = require("../../models/prefix");
const { Op, fn, col, where: sqlWhere } = require("sequelize");
const designation = require("../../models/designation");
const attendance = require("../../models/attendance");
const bill = require("../../models/bill");
const bill_info = require("../../models/bill_info");
const leave_application = require("../../models/leave_application");
const Basic = require("../../models/basic");
const Allowance = require("../../models/allowance");
const deduction = require("../../models/deductions");
const document = require("../../models/documents");
const bankAccnt = require("../../models/bankAccnt");
const leave_balance = require("../../models/leaveBalance");
const { assignInitialCasualLeave, recalcLeaveAfterJoiningDateChange } = require("../../helper/initialCasualLeave");
const Designation = require("../../models/designation");
const Tenant = require("../../models/tenant");
const Subscription = require("../../models/subscription");
const pin_code_master = require("../../models/pin_code_master");
const Department = require("../../models/department");
const { writeAudit, toPlain } = require("../../helper/auditLog");
const WeekOff = require("../../helper/weekOff");
const {
  resolveProfileImagePath,
  mirrorProfileImageToUpload,
  renameProfileImageToEmpId,
  unlinkProfileImage,
  faceDataPublicUrl,
} = require("../../helper/faceData");

/**
 * Generate next empCode for tenant+branch using Prefix master.
 * Format: {prefix}{NNNN} e.g. QTPL0357
 * Sequence is tenant-wide for that prefix because DB unique is (tenantId, empCode).
 */
async function generateNextEmpCode(tenantId, branchId) {
  const getprefix = await Prefix.findOne({
    where: {
      tenantId,
      branchId,
      status: "active",
    },
  });

  if (!getprefix?.name) {
    const err = new Error(
      "Company prefix not configured for this branch. Please set it in Master > Company Prefix.",
    );
    err.code = "PREFIX_MISSING";
    throw err;
  }

  const prefixName = String(getprefix.name).trim();
  // Unique constraint is (tenantId, empCode) — scan whole tenant for this prefix
  const employees = await empPersonal.findAll({
    where: {
      tenantId,
      empCode: { [Op.like]: `${prefixName}%` },
    },
    attributes: ["empCode"],
    raw: true,
  });

  let maxNum = 0;
  const prefixLen = prefixName.length;
  for (const e of employees) {
    const code = String(e.empCode || "");
    if (!code.startsWith(prefixName)) continue;
    const suffix = code.slice(prefixLen);
    if (/^\d+$/.test(suffix)) {
      maxNum = Math.max(maxNum, parseInt(suffix, 10));
    }
  }

  // Retry-safe: keep trying until free (handles races / gaps)
  let next = maxNum + 1;
  for (let attempt = 0; attempt < 20; attempt++) {
    const pad = Math.max(4, String(next).length);
    const candidate = `${prefixName}${String(next).padStart(pad, "0")}`;
    const taken = await empPersonal.findOne({
      where: { tenantId, empCode: candidate },
      attributes: ["id"],
      raw: true,
    });
    if (!taken) return candidate;
    next += 1;
  }

  const err = new Error("Unable to generate a unique employee code. Please try again.");
  err.code = "EMPCODE_GEN_FAILED";
  throw err;
}

function isBlankEmpCode(value) {
  return value == null || String(value).trim() === "";
}

function isBlank(value) {
  return value == null || String(value).trim() === "";
}

// Rejected self-registration requests must never be listed as employees.
// emp_status can be NULL on legacy rows, so only "rejected" is excluded.
const NOT_REJECTED = {
  [Op.or]: [{ emp_status: { [Op.is]: null } }, { emp_status: { [Op.ne]: "rejected" } }],
};

// Exact, case-insensitive email match (no LIKE wildcards).
const emailEquals = (email) =>
  sqlWhere(fn("LOWER", col("email")), String(email).trim().toLowerCase());

// Only these roles use multi-branch access (see Helper.isBranchAccessRole).
const MULTI_BRANCH_ROLES = ["director", "manager"];

/**
 * Validates optional identity/profile fields: blank is allowed, but an entered
 * value must be valid. Returns an error message or null.
 */
function validateOptionalEmpFields({ email, adhaarNo, panNo, alternateMobile, gender, martialStatus, bloodGroup }) {
  if (!isBlank(email) && !Helper.isValidEmail(String(email).trim())) {
    return "Please enter a valid email address";
  }
  if (!isBlank(adhaarNo) && !Helper.isValidAadhaar(String(adhaarNo).replace(/\s|-/g, ""))) {
    return "Please enter a valid 12 digit Aadhaar number";
  }
  if (!isBlank(panNo) && !Helper.isValidPAN(String(panNo).trim().toUpperCase())) {
    return "Please enter a valid PAN (e.g., ABCDE1234F)";
  }
  if (!isBlank(alternateMobile) && !Helper.isValidMobile(String(alternateMobile).trim())) {
    return "Please enter a valid 10 digit alternate mobile number";
  }
  const enums = [
    ["Gender", gender, empPersonal.rawAttributes.gender.values],
    ["Marital Status", martialStatus, empPersonal.rawAttributes.martialStatus.values],
    ["Blood Group", bloodGroup, empPersonal.rawAttributes.bloodGroup.values],
  ];
  for (const [label, value, allowed] of enums) {
    if (!isBlank(value) && !allowed.includes(value)) {
      return `${label} must be one of: ${allowed.join(", ")}`;
    }
  }
  return null;
}

function multiBranchError(role, branchIds) {
  if (branchIds.length > 1 && !MULTI_BRANCH_ROLES.includes(String(role || "").toLowerCase())) {
    return "Only Director or Manager roles can be assigned to multiple branches. Please select a single branch.";
  }
  return null;
}

/** Maps DB-level failures caused by bad input to a clear 400 instead of a 500. */
function dbErrorMessage(error) {
  if (error?.name === "SequelizeUniqueConstraintError") {
    const fields = error?.fields || {};
    const constraint = String(error?.parent?.constraint || "");
    if (fields.empCode || constraint.includes("emp_code") || constraint.includes("code")) {
      return "Employee Code Already Exists";
    }
    if (fields.email || constraint.includes("email")) return "Email Already Exists";
    if (fields.mobile || constraint.includes("mobile")) return "Mobile Already Exists";
    return "A record with these details already exists";
  }
  if (error?.name === "SequelizeValidationError") {
    return error?.errors?.[0]?.message || "Invalid employee details";
  }
  if (error?.name === "SequelizeDatabaseError") {
    return "Invalid employee details. Please check the entered values.";
  }
  return null;
}

exports.CheckTenant = async (req, res) => {
  
  const { companyCode } = req.body;
  try {
    if (!companyCode) {
      return Helper.response(false, "Company code is required", [], res, 400);
    }
    const tenant = await Tenant.findOne({
      where: { companyCode,status: "active" },
    });
    if (!tenant) {
      return Helper.response(false, "No Company Found", {}, res, 404);
    }
    return Helper.response(
      true,
      "Company found",
      { tenantId: tenant.id, companyName: tenant.companyName },
      res,
      200,
    );
  } catch (error) {
    console.error("Error checking tenant:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

/** Parse DOB from DD/MM/YYYY, YYYY-MM-DD, or Date-parseable string. */
function parseRegisterDob(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [dd, mm, yyyy] = s.split("/");
    const d = new Date(`${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s.slice(0, 10));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Mobile / Employee Portal self-registration.
 * multipart/form-data: firstName, lastName, mobile, email, dateOfBirth, age, gender, companyCode, profileImage?, photoHash?
 */
exports.RegisterAppEmp = async (req, res) => {
  let {
    firstName,
    lastName,
    mobile,
    email,
    dateOfBirth,
    age,
    gender,
    companyCode,
    photoHash,
  } = req.body || {};

  const profileImage = req.file ? req.file.filename : null;
  // Prefer multer's real path — avoids ENOENT when FACE_DATA_PATH was unavailable
  const uploadPath = req.file?.path
    ? req.file.path
    : profileImage
      ? resolveProfileImagePath(profileImage)
      : null;

  const cleanupUpload = () => {
    if (req.file?.path) unlinkProfileImage(req.file.path);
    else if (profileImage) unlinkProfileImage(profileImage);
  };

  firstName = firstName != null ? String(firstName).trim() : "";
  lastName = lastName != null ? String(lastName).trim() : "";
  mobile = mobile != null ? String(mobile).trim() : "";
  email = email != null ? String(email).trim() : "";
  companyCode = companyCode != null ? String(companyCode).trim() : "";
  gender = gender != null ? String(gender).trim() : "";
  photoHash = photoHash != null ? String(photoHash).trim().toLowerCase() : "";

  const tenant = await Tenant.findOne({
    where: { companyCode },
  });
  if (!tenant) {
    cleanupUpload();
    return Helper.response(false, "No Company Found", {}, res, 400);
  }

  const tenantId = tenant?.id;

  if (!tenantId || !firstName || !lastName || !mobile || !email || !companyCode) {
    cleanupUpload();
    return Helper.response(false, "All fields must be provided", [], res, 400);
  }

  if (
    typeof Helper.isValidPersonName === "function" &&
    (!Helper.isValidPersonName(firstName) || !Helper.isValidPersonName(lastName))
  ) {
    cleanupUpload();
    return Helper.response(
      false,
      "Enter a valid first and last name (letters only, min 2 characters)",
      [],
      res,
      400,
    );
  }

  if (!Helper.isValidMobile(mobile)) {
    cleanupUpload();
    return Helper.response(false, "Invalid mobile number format", [], res, 400);
  }

  if (!Helper.isValidEmail(email)) {
    cleanupUpload();
    return Helper.response(false, "Invalid email format", [], res, 400);
  }

  try {
    let profileImageHash = null;
    if (uploadPath && fs.existsSync(uploadPath)) {
      const buf = fs.readFileSync(uploadPath);
      profileImageHash = crypto.createHash("sha256").update(buf).digest("hex");
      if (photoHash && photoHash !== profileImageHash) {
        // Client hash is advisory; trust server hash for storage/dupe check
      }
    } else if (profileImage) {
      console.warn("RegisterAppEmp: profile image file missing at", uploadPath);
    }

    if (profileImageHash) {
      const dupPhoto = await empPersonal.findOne({
        where: { tenantId, profileImageHash },
      });
      if (dupPhoto) {
        cleanupUpload();
        return Helper.response(
          false,
          "This photo was already used for another employee. Please capture a new live photo.",
          {},
          res,
          400,
        );
      }
    }

    const existsMobile = await empPersonal.findOne({ where: { mobile, tenantId ,status: "active"} });
    if (existsMobile) {
      cleanupUpload();
      return Helper.response(false, "Mobile Already Exists", {}, res, 400);
    }
    if (email) {
      const existsEmail = await empPersonal.findOne({ where: { email, tenantId ,status: "active"} });
      if (existsEmail) {
        cleanupUpload();
        return Helper.response(false, "Email Already Exists", {}, res, 400);
      }
    }

    const dob = parseRegisterDob(dateOfBirth);
    if (!dob) {
      cleanupUpload();
      return Helper.response(false, "Invalid date of birth", {}, res, 400);
    }
    const today = new Date();
    let ageFromDob = today.getFullYear() - dob.getFullYear();
    const monthDiff = today.getMonth() - dob.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) {
      ageFromDob -= 1;
    }
    if (ageFromDob < 18) {
      cleanupUpload();
      return Helper.response(
        false,
        "You must be at least 18 years old to register",
        {},
        res,
        400,
      );
    }
    const ageNum = Number(age);
    const newEmp = await empPersonal.create({
      tenantId,
      firstName,
      lastName,
      mobile,
      email: email || null,
      dateOfBirth: dob,
      age: Number.isFinite(ageNum) && ageNum > 0 ? Math.round(ageNum) : ageFromDob,
      gender: gender || null,
      profileImage: null,
      profileImageHash: profileImageHash || null,
    });

    // Face file name = empPersonal UUID only (e.g. {id}.jpg)
    let finalImage = null;
    if (req.file?.path || profileImage) {
      finalImage = renameProfileImageToEmpId(
        req.file?.path || profileImage,
        newEmp.id,
      );
      if (finalImage) {
        newEmp.profileImage = finalImage;
        await newEmp.save();
      }
    }

    const plain = newEmp?.toJSON ? newEmp.toJSON() : newEmp;
    if (plain?.profileImage) {
      plain.profileImageUrl = faceDataPublicUrl(plain.profileImage);
    }
    if (plain?.profileImageHash) delete plain.profileImageHash;

    return Helper.response(
      true,
      "Employee created successfully",
      plain,
      res,
      200,
    );
  } catch (error) {
    cleanupUpload();
    console.error("Error creating employee:", error);
    return Helper.response(
      false,
      error?.errors?.[0]?.message || error?.message || "Server error",
      error,
      res,
      500,
    );
  }
};


exports.createEmp = async (req, res) => {
  let {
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
    city,
    country,
    state,
    status,
    empCode,
    empType,
    designationId,
    departmentId,
    joiningDate,
    education,
    reportingPersonId,
    shift_id,
    guarantorName,
    guarantorAge,
    guarantorRelation,
    guarantorAddress,
  } = req.body;

  const image = req.file ? req.file.filename : null;
  const tenantId = req.users && req.users.tenantId;

  let branchId = req.body?.branchId;
  const branchIds = Helper.normalizeBranchIds(
    req.body?.branchIds,
    branchId || (req.users && req.users.branchId),
  );
  if ((!branchId || branchId == "null") && branchIds.length) {
    branchId = branchIds[0];
  }
  if (!branchId || branchId == "null") {
    branchId = req.users && req.users.branchId;
  }

  if (!branchId || branchId == "null") {
    return Helper.response(false, "branchId is required!", {}, res, 200);
  }

  // if (
  //   !tenantId ||
  //   !firstName ||
  //   !lastName ||
  //   !email ||
  //   !mobile ||
  //   !dateOfBirth ||
  //   !age ||
  //   !gender ||
  //   !martialStatus ||
  //   !adhaarNo ||
  //   !panNo ||
  //   !fatherName ||
  //   !motherName ||
  //   !bloodGroup ||
  //   !nationality ||
  //   !pinCode ||
  //   !state ||
  //   !empType ||
  //   !departmentId ||
  //   !designationId ||
  //   !joiningDate
  // ) {
  //   return Helper.response(false, "All fields must be provided", [], res, 400);
  // }

  if (!tenantId || !firstName || !lastName || !mobile) {
    return Helper.response(false, "All fields must be provided", [], res, 400);
  }

  // if (!Helper.isValidEmail(email)) {
  //   return Helper.response(false, "Invalid email format", [], res, 400);
  // }

  // if (!Helper.isValidAadhaar(adhaarNo)) {
  //   return Helper.response(
  //     false,
  //     "Invalid Aadhaar number format",
  //     [],
  //     res,
  //     400
  //   );
  // }

  // if (!Helper.isValidPAN(panNo)) {
  //   return Helper.response(false, "Invalid PAN number format", [], res, 400);
  // }

  if (!Helper.isValidMobile(mobile)) {
    return Helper.response(false, "Invalid mobile number format", [], res, 400);
  }

  // email column is NOT NULL + unique, so it is effectively mandatory
  if (isBlank(email)) {
    return Helper.response(false, "Email is required", [], res, 400);
  }
  if (isBlank(dateOfBirth) || !Helper.isValidDOB(dateOfBirth)) {
    return Helper.response(false, "Please enter a valid Date of Birth", [], res, 400);
  }
  const fieldError = validateOptionalEmpFields({
    email, adhaarNo, panNo, alternateMobile, gender, martialStatus, bloodGroup,
  });
  if (fieldError) {
    return Helper.response(false, fieldError, [], res, 400);
  }
  const branchError = multiBranchError(req.body?.role, branchIds);
  if (branchError) {
    return Helper.response(false, branchError, [], res, 400);
  }
  email = String(email).trim();
  adhaarNo = isBlank(adhaarNo) ? null : String(adhaarNo).replace(/\s|-/g, "");
  panNo = isBlank(panNo) ? null : String(panNo).trim().toUpperCase();

  // if (!Helper.isValidDOB(dateOfBirth)) {
  //   return Helper.response(
  //     false,
  //     "DOB must be in dd/mm/yyyy format",
  //     [],
  //     res,
  //     400
  //   );
  // }

  // if (!Helper.isAgeAbove18(age)) {
  //   return Helper.response(false, "Age must be 18 or above", [], res, 400);
  // }

  // const allowedGender = empPersonal.rawAttributes.gender.values;

  // if (!allowedGender.includes(gender)) {
  //   return Helper.response(
  //     false,
  //     `Gender must be one of: ${allowedGender.join(", ")}`,
  //     {},
  //     res,
  //     400
  //   );
  // }

  // const allowedMartialStatus = empPersonal.rawAttributes.martialStatus.values;
  // if (!allowedMartialStatus.includes(martialStatus)) {
  //   return Helper.response(false, "Marital Status is required", {}, res, 400);
  // }

  // const allowedBloodGroups = empPersonal.rawAttributes.bloodGroup.values;
  // if (!allowedBloodGroups.includes(bloodGroup)) {
  //   return Helper.response(
  //     false,
  //     `Blood Group must be one of: ${allowedBloodGroups.join(", ")}`,
  //     {},
  //     res,
  //     400
  //   );
  // }

  try {
    // ── Subscription seat validation ──────────────────────────────────────
    const activeSub = await Subscription.findOne({
      where: {
        tenantId,
        status: "active",
        endsAt: { [Op.gte]: new Date() },
      },
      order: [["endsAt", "DESC"]],
    });

    if (activeSub && activeSub.seats != null) {
      const currentEmpCount = await empPersonal.count({
        where: { tenantId, status: "active" },
      });
      if (currentEmpCount >= activeSub.seats) {
        return Helper.response(
          false,
          `Employee limit reached. Your current subscription allows only ${activeSub.seats} employee(s). Please upgrade your plan to add more.`,
          {},
          res,
          200
        );
      }
    }
    // ─────────────────────────────────────────────────────────────────────

    // Auto-generate empCode from Prefix (tenant + branch) when frontend does not send it
    if (isBlankEmpCode(empCode)) {
      try {
        empCode = await generateNextEmpCode(tenantId, branchId);
      } catch (genErr) {
        if (genErr?.code === "PREFIX_MISSING" || genErr?.code === "EMPCODE_GEN_FAILED") {
          return Helper.response(false, genErr.message, {}, res, 200);
        }
        throw genErr;
      }
    } else {
      empCode = String(empCode).trim();
    }

    // A candidate who self-registered (pending approval, usually no branch yet)
    // must be approved from the Pending Employee List, not added again.
    const pendingRegistration = await empPersonal.findOne({
      where: {
        tenantId,
        emp_status: "pending",
        [Op.or]: [{ mobile }, emailEquals(email)],
      },
      attributes: ["id", "firstName", "lastName"],
      raw: true,
    });
    if (pendingRegistration) {
      return Helper.response(
        false,
        `${pendingRegistration.firstName || "This candidate"} ${pendingRegistration.lastName || ""}`.trim() +
          " has already registered and the request is pending approval. Please approve or reject it from the Pending Employee List.",
        { pendingEmployeeId: pendingRegistration.id },
        res,
        409,
      );
    }

    const [existsMobile, existsEmail, existsEmpCode] = await Promise.all([
      empPersonal.findOne({ where: { mobile, tenantId, branchId, ...NOT_REJECTED } }),
      empPersonal.findOne({ where: { [Op.and]: [emailEquals(email), { tenantId, branchId }, NOT_REJECTED] } }),
      empPersonal.findOne({ where: { empCode, tenantId } }),
    ]);

    if (existsMobile) {
      return Helper.response(false, "Mobile Already Exists", {}, res, 400);
    }
    if (existsEmail) {
      return Helper.response(false, "Email Already Exists", {}, res, 400);
    }
    if (existsEmpCode) {
      return Helper.response(
        false,
        "Employee Code Already Exists",
        {},
        res,
        400,
      );
    }

    const newEmp = await empPersonal.create({
      tenantId,
      firstName,
      lastName,
      mobile,
      alternateMobile,
      email,
      permanentAddress,
      currentAddress,
      dateOfBirth:
        new Date(dateOfBirth.split("/").reverse().join("-")) || "01/01/1970",
      age: age || 18,
      gender,
      reportingPersonId,
      martialStatus,
      adhaarNo,
      panNo,
      fatherName,
      motherName,
      bloodGroup,
      nationality,
      pinCode,
      joiningDate: joiningDate || "01/01/1970",
      education: education ? String(education).trim().slice(0, 255) : null,
      empCode,
      departmentId,
      designationId,
      state,
      city,
      country,
      status: status || "active",
      createdBy: req.users && req.users.id,
      updatedBy: req.users && req.users.id,
      profileImage: null,
      empType: empType,
      shift_id,
      week_off_days: WeekOff.sanitizeWeekOffDays(req.body?.week_off_days),
      branchId,
      branchIds: branchIds.length ? branchIds : [branchId],
      guarantorName,
      guarantorAge,
      guarantorRelation,
      guarantorAddress,
      role: isBlank(req.body?.role) ? null : req.body.role,
      emp_status:'approved',
      deviceId: Helper.getIpAddress(req),
    });
    if (image || req.file?.path) {
      const finalImage = renameProfileImageToEmpId(
        req.file?.path || image,
        newEmp.id,
      );
      if (finalImage) {
        newEmp.profileImage = finalImage;
        await newEmp.save();
      }
    }
    try {
      await assignInitialCasualLeave({
        employeeId: newEmp.id,
        tenantId,
        branchId: newEmp.branchId || branchId,
        createdBy: req.users && req.users.id,
        joiningDate: newEmp.joiningDate,
      });
    } catch (leaveError) {
      console.error("Initial CL could not be assigned:", leaveError?.message || leaveError);
    }
    await writeAudit({
      req,
      actionType: "EMP_CREATE",
      referenceId: newEmp?.id,
      employeeId: newEmp.id,
      oldValue: null,
      newValue: newEmp,
      remarks: "Employee joined / created",
    });
    return Helper.response(
      true,
      "Employee created successfully",
      newEmp,
      res,
      201,
    );
  } catch (error) {
    console.error("Error creating employee:", error);
    const inputError = dbErrorMessage(error);
    if (inputError) {
      return Helper.response(false, inputError, {}, res, 400);
    }
    return Helper.response(
      false,
      error?.errors?.[0]?.message || error?.message || "Failed to create employee",
      {},
      res,
      500,
    );
  }
};

exports.getEmp = async (req, res) => {
  const tenantId = req.users && req.users.tenantId;
  // Prefer branchId from request body (dropdown-selected), fallback to JWT branchId
  let branchId = (req.body && req.body.branchId && req.body.branchId !== 'null' && req.body.branchId !== '')
    ? req.body.branchId
    : (req.users && req.users.branchId);
  const bodyBranchIds = Helper.normalizeBranchIds(req.body?.branchIds, branchId);
  if ((!branchId || branchId == "null") && bodyBranchIds.length) {
    branchId = bodyBranchIds[0];
  }
  const { email } = req.body || {};

  try {
    if (!tenantId) {
      return Helper.response(false, "Tenant ID is required", [], res, 400);
    }
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    const totalEmployee = await empPersonal.count({
      where: { tenantId, branchId, ...NOT_REJECTED },
    });

    const ActiveEmployee = await empPersonal.count({
      where: { tenantId, branchId, status: "active", ...NOT_REJECTED },
    });

    const InactiveEmployee = await empPersonal.count({
      where: { tenantId, branchId, status: "inactive", ...NOT_REJECTED },
    });

    const newJoiners = await empPersonal.count({
      where: {
        ...NOT_REJECTED,
        tenantId,
        branchId,
        status: "active",
        createdAt: {
          [Op.gte]: new Date(new Date().setDate(new Date().getDate() - 30)),
        },
      },
    });

    const cardData = {
      totalEmployee,
      ActiveEmployee,
      InactiveEmployee,
      newJoiners,
    };

    if (email) {
      const emp = await empPersonal.findOne({
        where: { email, tenantId, branchId },
      });

      if (!emp) {
        return Helper.response(false, "Employee not found", [], res, 404);
      }
      const emptypes = await EmploymentType.findOne({
        where: { id: emp.empType, tenantId, branchId },
      });
      const formattedEmp = {
        ...emp.toJSON(),
        createdAt: Helper.formatToIST(emp.createdAt, "YYYY-MM-DD HH:mm:ss"),
        emptypename: emptypes ? emptypes.name : null,
      };

      return Helper.response(
        true,
        "Employee fetched successfully",
        {
          formattedEmp,
          cardData,
        },
        res,
        200,
      );
    } else {
      const ActiveEmps = await empPersonal.findAll({
        raw: true,
        where: { tenantId, status: "active", branchId, ...NOT_REJECTED },
        order: [
          ["firstName", "ASC"],
          ["lastName", "ASC"],
        ],
      });
      const emps = await empPersonal.findAll({
        raw: true,
        where: { tenantId, branchId, ...NOT_REJECTED },
        order: [
          ["firstName", "ASC"],
          ["lastName", "ASC"],
        ],
      });
      const Inactivemps = await empPersonal.findAll({
        raw: true,
        where: { tenantId, status: "inactive", branchId, ...NOT_REJECTED },
        order: [
          ["firstName", "ASC"],
          ["lastName", "ASC"],
        ],
      });
      const newJoinersList = await empPersonal.findAll({
        where: {
          ...NOT_REJECTED,
          tenantId,
          branchId,
          status: "active",
          createdAt: {
            [Op.gte]: new Date(new Date().setDate(new Date().getDate() - 30)),
          },
        },
        order: [
          ["firstName", "ASC"],
          ["lastName", "ASC"],
        ],
        raw: true,
      });

      /**
       * Batch-load empType / designation / department once.
       * Per-employee findOne + Promise.all exhausted Postgres locks
       * (53200 out of shared memory / max_locks_per_transaction).
       */
      const allEmpRows = [...emps, ...ActiveEmps, ...Inactivemps, ...newJoinersList];
      const empTypeIds = [
        ...new Set(allEmpRows.map((e) => e.empType).filter(Boolean)),
      ];
      const desigIds = [
        ...new Set(allEmpRows.map((e) => e.designationId).filter(Boolean)),
      ];
      const deptIds = [
        ...new Set(allEmpRows.map((e) => e.departmentId).filter(Boolean)),
      ];

      const [empTypeRows, desigRows, deptRows] = await Promise.all([
        empTypeIds.length
          ? EmploymentType.findAll({
              where: { id: { [Op.in]: empTypeIds }, tenantId, branchId },
              attributes: ["id", "name"],
              raw: true,
            })
          : Promise.resolve([]),
        desigIds.length
          ? designation.findAll({
              where: { id: { [Op.in]: desigIds }, tenantId, branchId },
              attributes: ["id", "name"],
              raw: true,
            })
          : Promise.resolve([]),
        deptIds.length
          ? Department.findAll({
              where: { id: { [Op.in]: deptIds }, tenantId, branchId },
              attributes: ["id", "name"],
              raw: true,
            })
          : Promise.resolve([]),
      ]);

      const empTypeById = Object.fromEntries(
        (empTypeRows || []).map((r) => [r.id, r.name]),
      );
      const desigById = Object.fromEntries(
        (desigRows || []).map((r) => [r.id, r.name]),
      );
      const deptById = Object.fromEntries(
        (deptRows || []).map((r) => [r.id, r.name]),
      );

      const formatEmpRow = (emp) => ({
        ...emp,
        createdAt: Helper.formatToIST(emp.createdAt, "YYYY-MM-DD HH:mm:ss"),
        emptypename: emp.empType ? empTypeById[emp.empType] || null : null,
        designation: emp.designationId
          ? desigById[emp.designationId] || null
          : null,
        department: emp.departmentId ? deptById[emp.departmentId] || null : null,
      });

      const formattedEmps = emps.map(formatEmpRow);
      const formattedActiveEmps = ActiveEmps.map(formatEmpRow);
      const formattedInactivemps = Inactivemps.map(formatEmpRow);
      const formattednewJoinermps = newJoinersList.map(formatEmpRow);

      return Helper.response(
        true,
        "Employees fetched successfully",
        {
          formattedEmps,
          formattedActiveEmps,
          cardData,
          formattedInactivemps,
          formattednewJoinermps,
        },
        res,
        200,
      );
    }
  } catch (error) {
    console.error("Error fetching employee:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.activeLocation = async (req, res) => {
  const { id, isLocation, isofflineAtt, isofflineAllTimeAtt } = req.body;

  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;
  try {
    if (!tenantId) {
      return Helper.response(false, "Tenant ID is required", [], res, 400);
    }
    // if (!isLocation) {
    //   return Helper.response(false, "Location is required", [], res, 400);
    // }
    if (!id) {
      return Helper.response(false, "Employee ID is required", [], res, 400);
    }
    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }
    const existingEmp = await empPersonal.findOne({
      where: { id, tenantId, branchId },
    });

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

    const updateData = {};

    updateData.updatedBy = req.users && req.users.id;
    updateData.deviceId = Helper.getIpAddress(req);
    updateData.isLocation = isLocation ?? updateData.isLocation;
    updateData.isofflineAtt = isofflineAtt ?? updateData.isofflineAtt;
    updateData.isofflineAllTimeAtt =
      isofflineAllTimeAtt ?? updateData.isofflineAllTimeAtt;
    updateData.branchId = branchId;

    await existingEmp.update(updateData);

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

exports.updateEmp = async (req, res) => {
  const {
    id,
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
    designationId,
    departmentId,
    shift_id,
    pinCode,
    country,
    city,
    empType,
    state,
    status,
    reportingPersonId,
    joiningDate,
    education,
    empCode,
    role,
    guarantorName,
    guarantorAge,
    guarantorRelation,
    guarantorAddress,
    type,
    emp_status,
    isContractual,
    hourlyRate
  } = req.body;

  // const image = req.file ? req.file.filename : null;

  const tenantId = req.users && req.users.tenantId;
  let branchId = req.body?.branchId;
  const branchIds = Helper.normalizeBranchIds(
    req.body?.branchIds,
    branchId || (req.users && req.users.branchId),
  );
  if ((!branchId || branchId == "null") && branchIds.length) {
    branchId = branchIds[0];
  }
  if (!branchId || branchId == "null") {
    branchId = req.users && req.users.branchId;
  }
  const isPendingAction = type == "pending_employee";
  const isRejection = isPendingAction && String(emp_status || "").toLowerCase() === "rejected";
  try {
    if (!tenantId) {
      return Helper.response(false, "Tenant ID is required", [], res, 400);
    }
    if (!id) {
      return Helper.response(false, "Employee ID is required", [], res, 400);
    }
    if (!isRejection && (!branchId || branchId == "null")) {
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

    // Rejecting a pending request only changes its status. Previously the
    // header branch was written onto the candidate here, so the rejected
    // request showed up in that branch's employee list.
    if (isRejection) {
      const oldEmp = toPlain(existingEmp);
      await existingEmp.update({
        emp_status: "rejected",
        updatedBy: req.users && req.users.id,
      });
      await writeAudit({
        req,
        actionType: "EMP_UPDATE",
        referenceId: existingEmp.id,
        employeeId: existingEmp.id,
        oldValue: oldEmp,
        newValue: toPlain(existingEmp),
        remarks: "Pending employee request rejected",
      });
      return Helper.response(true, "Employee request rejected", existingEmp, res, 200);
    }

    if (isPendingAction || email !== undefined) {
      if (isBlank(email)) {
        return Helper.response(false, "Email is required", [], res, 400);
      }
    }
    const fieldError = validateOptionalEmpFields({
      email, adhaarNo, panNo, alternateMobile, gender, martialStatus, bloodGroup,
    });
    if (fieldError) {
      return Helper.response(false, fieldError, [], res, 400);
    }
    if (req.body?.branchIds !== undefined) {
      const branchError = multiBranchError(role !== undefined ? role : existingEmp.role, branchIds);
      if (branchError) {
        return Helper.response(false, branchError, [], res, 400);
      }
    }

    // Approving a pending request: block it when the same person was already
    // added directly as an employee in the target branch.
    if (isPendingAction && String(emp_status || "").toLowerCase() === "approved") {
      const approvedDuplicate = await empPersonal.findOne({
        where: {
          tenantId,
          branchId,
          id: { [Op.ne]: id },
          emp_status: "approved",
          mobile: mobile !== undefined ? mobile : existingEmp.mobile,
        },
        attributes: ["id", "empCode"],
        raw: true,
      });
      if (approvedDuplicate) {
        return Helper.response(
          false,
          `An employee with this mobile number already exists in this branch${approvedDuplicate.empCode ? ` (${approvedDuplicate.empCode})` : ""}. Please reject this pending request instead.`,
          {},
          res,
          409,
        );
      }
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
    if (status !== undefined) updateData.status = status;
    if (permanentAddress !== undefined)
      updateData.permanentAddress = permanentAddress;
    if (alternateMobile !== undefined)
      updateData.alternateMobile = alternateMobile;
    if (currentAddress !== undefined)
      updateData.currentAddress = currentAddress;
    // if (image !== undefined) updateData.profileImage = image;
    if (empType !== undefined) updateData.empType = empType;
    if (designationId !== undefined) updateData.designationId = designationId;
    if (departmentId !== undefined) updateData.departmentId = departmentId;
    if (shift_id !== undefined) updateData.shift_id = shift_id;
    if (req.body?.week_off_days !== undefined)
      updateData.week_off_days = WeekOff.sanitizeWeekOffDays(req.body.week_off_days);
    if (reportingPersonId !== undefined)
      updateData.reportingPersonId = reportingPersonId;
    if (joiningDate !== undefined) updateData.joiningDate = joiningDate;
    if (education !== undefined) {
      updateData.education = education ? String(education).trim().slice(0, 255) : null;
    }
    if (guarantorName != undefined) updateData.guarantorName = guarantorName;
    if (guarantorAge != undefined) updateData.guarantorAge = guarantorAge;
    if (guarantorRelation != undefined) updateData.guarantorRelation = guarantorRelation;
    if (guarantorAddress != undefined) updateData.guarantorAddress = guarantorAddress;
    if (branchId !== undefined) updateData.branchId = branchId;
    if (req.body?.branchIds !== undefined || branchIds.length) {
      updateData.branchIds = branchIds.length ? branchIds : [branchId];
    }

    // Pending employee approval: auto empCode if frontend / existing record has none
    if (type == "pending_employee") {
      updateData.emp_status = emp_status || "pending";

      if (String(updateData.emp_status).toLowerCase() === "approved") {
        const hasIncoming = !isBlankEmpCode(empCode);
        const hasExisting = !isBlankEmpCode(existingEmp.empCode);

        if (hasIncoming) {
          updateData.empCode = String(empCode).trim();
        } else if (!hasExisting) {
          try {
            updateData.empCode = await generateNextEmpCode(tenantId, branchId);
          } catch (genErr) {
            if (genErr?.code === "PREFIX_MISSING" || genErr?.code === "EMPCODE_GEN_FAILED") {
              return Helper.response(false, genErr.message, {}, res, 200);
            }
            throw genErr;
          }
        }
      } else if (!isBlankEmpCode(empCode)) {
        updateData.empCode = String(empCode).trim();
      }
    } else if (empCode != undefined) {
      updateData.empCode = empCode;
    }

    // Unique empCode check when setting/changing code (DB: tenantId + empCode)
    if (updateData.empCode != null && updateData.empCode !== existingEmp.empCode) {
      const codeTaken = await empPersonal.findOne({
        where: {
          empCode: updateData.empCode,
          tenantId,
          id: { [Op.ne]: id },
        },
      });
      if (codeTaken) {
        return Helper.response(false, "Employee Code Already Exists", {}, res, 400);
      }
    }

    updateData.updatedBy = req.users && req.users.id;
    updateData.deviceId = Helper.getIpAddress(req);
    if (role !== undefined) updateData.role = role;
    if (isContractual !== undefined) updateData.isContractual = isContractual;
    if (hourlyRate !== undefined) updateData.hourlyRate = hourlyRate;
    // updateEmp — before save, capture old:
    const oldEmp = toPlain(existingEmp);
    const wasPending = String(existingEmp.emp_status || "").toLowerCase() === "pending";
    const newEmp = toPlain(existingEmp);
    await existingEmp.update(updateData);
    // Joining date changed → re-apply the CL credit rule to open (not yet paid) months only.
    let leaveRecalculation = null;
    if (joiningDate !== undefined) {
      leaveRecalculation = await recalcLeaveAfterJoiningDateChange({
        req,
        employeeId: existingEmp.id,
        tenantId,
        branchId: existingEmp.branchId || branchId,
        oldJoiningDate: oldEmp.joiningDate,
      });
    }
    const becameApproved =
      isPendingAction &&
      wasPending &&
      String(existingEmp.emp_status || "").toLowerCase() === "approved";
    if (becameApproved) {
      try {
        await assignInitialCasualLeave({
          employeeId: existingEmp.id,
          tenantId,
          branchId: existingEmp.branchId || branchId,
          createdBy: req.users && req.users.id,
          joiningDate: existingEmp.joiningDate,
        });
      } catch (leaveError) {
        console.error("Initial CL could not be assigned:", leaveError?.message || leaveError);
      }
    }
    await writeAudit({
      req,
      actionType: "EMP_UPDATE",
      referenceId: existingEmp.id,
      employeeId: existingEmp.id,
      oldValue: oldEmp,
      newValue: newEmp,
      remarks: "Employee profile updated",
    });
    if (
      req.body.branchId !== undefined &&
      req.body.branchId !== existingEmp.branchId
    ) {
      await Helper.updateEmployeeBranchEverywhere({
        employeeId: id,
        tenantId,
        newBranchId: req.body.branchId,
        updatedBy: req.users.id,
      });
    }

    if (leaveRecalculation && existingEmp.dataValues) {
      existingEmp.dataValues.leaveRecalculation = leaveRecalculation;
    }
    return Helper.response(
      true,
      "Employee updated successfully",
      existingEmp,
      res,
      200,
    );
  } catch (error) {
    console.error("Error updating employee:", error);
    const inputError = dbErrorMessage(error);
    if (inputError) {
      return Helper.response(false, inputError, [], res, 400);
    }
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.deleteEmp = async (req, res) => {
  const { id } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;

  try {
    if (!id || !tenantId || !branchId) {
      return Helper.response(
        false,
        "id,branchId and tenantId must be provided",
        [],
        res,
        400,
      );
    }

    const emp = await empPersonal.findOne({
      where: { id, tenantId, branchId },
    });

    if (!emp) {
      return Helper.response(false, "Employee not found", [], res, 404);
    }
    await attendance.destroy({ where: { employeeId: id, tenantId, branchId } });
    await bill.destroy({ where: { employeeId: id, tenantId, branchId } });
    await bill_info.destroy({ where: { employeeId: id, tenantId, branchId } });
    await leave_application.destroy({
      where: { employeeId: id, tenantId, branchId },
    });
    await Basic.destroy({ where: { employeeId: id, tenantId, branchId } });
    await Allowance.destroy({ where: { employeeId: id, tenantId, branchId } });
    //  await deduction.destroy({ where: {employeeId: id, tenantId } });
    //  await deduction.destroy({ where: { employeeId:id, tenantId } });
    await bankAccnt.destroy({ where: { employeeId: id, tenantId, branchId } });
    await document.destroy({ where: { employeeId: id, tenantId, branchId } });
    await leave_balance.destroy({
      where: { employeeId: id, tenantId, branchId },
    });
    await writeAudit({
      req,
      actionType: "EMP_DELETE",
      referenceId: emp.id,
      employeeId: emp.id,
      oldValue: emp,
      newValue: null,
      remarks: "Employee deleted",
    });
    await emp.destroy();

    return Helper.response(true, "Employee deleted successfully", [], res, 200);
  } catch (error) {
    console.error("Error deleting employee:", error);
    return Helper.response(false, error?.message, [], res, 500);
  }
};

exports.uploadImage = async (req, res) => {
  const { id } = req.body;
  const tenantId = req.users && req.users.tenantId;
  const image = req.file ? req.file.filename : null;
  const uploadedPath = req.file?.path || null;
  if (!tenantId || !id) {
    if (uploadedPath || image) unlinkProfileImage(uploadedPath || image);
    return Helper.response(
      false,
      "Tenant ID and Employee ID are required",
      [],
      res,
      400,
    );
  }

  if (!image) {
    return Helper.response(false, "No image uploaded", [], res, 400);
  }

  try {
    // Pending employees may not have branchId yet — match by tenant + id only
    const emp = await empPersonal.findOne({
      where: { id, tenantId },
    });
    if (!emp) {
      unlinkProfileImage(uploadedPath || image);
      return Helper.response(false, "Employee not found", [], res, 404);
    }

    const newPath =
      uploadedPath && fs.existsSync(uploadedPath)
        ? uploadedPath
        : resolveProfileImagePath(image);
    let profileImageHash = null;
    if (newPath && fs.existsSync(newPath)) {
      profileImageHash = crypto
        .createHash("sha256")
        .update(fs.readFileSync(newPath))
        .digest("hex");
      const dup = await empPersonal.findOne({
        where: {
          tenantId,
          profileImageHash,
          id: { [Op.ne]: id },
        },
      });
      if (dup) {
        unlinkProfileImage(uploadedPath || image);
        return Helper.response(
          false,
          "This photo was already used for another employee. Please choose a different image.",
          {},
          res,
          400,
        );
      }
    }

    const finalName = renameProfileImageToEmpId(uploadedPath || image, id);
    if (!finalName) {
      unlinkProfileImage(uploadedPath || image);
      return Helper.response(false, "Failed to save profile image", [], res, 500);
    }

    // Old file if it was a different name than {empId}.ext
    if (emp.profileImage && emp.profileImage !== finalName) {
      unlinkProfileImage(emp.profileImage);
    }

    emp.profileImage = finalName;
    if (profileImageHash) emp.profileImageHash = profileImageHash;
    emp.updatedBy = req.users && req.users.id;
    await emp.save();

    const plain = emp?.toJSON ? emp.toJSON() : emp;
    if (plain?.profileImage) {
      plain.profileImageUrl = faceDataPublicUrl(plain.profileImage);
    }

    return Helper.response(
      true,
      "Profile image updated successfully",
      plain,
      res,
      200,
    );
  } catch (error) {
    console.error("Error uploading profile image:", error);

    if (uploadedPath || image) unlinkProfileImage(uploadedPath || image);
    return Helper.response(false, "Internal server error", [], res, 500);
  }
};

exports.getUploadedImage = async (req, res) => {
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

exports.employeeList = async (req, res) => {
  // console.log("api called");

  const tenantId = req.users && req.users.tenantId;
  const branchId = req.users && req.users.branchId;
  console.log(branchId, "branchid");

  try {
    if (!tenantId) {
      return Helper.response(false, "TenantId is required!", {}, res, 200);
    }

    if (!branchId || branchId == "null") {
      return Helper.response(false, "branchId is required!", {}, res, 200);
    }

    // If the caller passes includeInactive:true, return all statuses
    // (used by Generated Salary page so inactive-employee slips are visible).
    // Every other caller omits this flag and still gets active-only.
    const includeInactive = req.body && req.body.includeInactive === true;

    const whereClause = includeInactive
      ? { tenantId, branchId, ...NOT_REJECTED }
      : { tenantId, branchId, status: "active", ...NOT_REJECTED };

    const employees = await empPersonal.findAll({
      where: whereClause,
      attributes: ["id", "firstName", "lastName", "empCode", "status"],
      order: [["firstName", "ASC"]],
      raw: true,
    });

    const dropdown = [
      { label: "All", value: "All" },
      ...employees.map((emp) => ({
        label: includeInactive && emp.status == "inactive"
          ? `${emp.firstName} ${emp.lastName}-${emp.empCode} (Inactive)`
          : `${emp.firstName} ${emp.lastName}-${emp.empCode}`,
        value: emp.id,
      })),
    ];

    return Helper.response(
      true,
      "Employee list Fetched Successfully!",
      dropdown,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching employee list:", error);
    return Helper.response(false, "Internal server error", [], res, 500);
  }
};

/**
 * Bulk-approve all (or selected) pending employees into one branch.
 * body: { branchId, employeeIds?: string[] }
 */
exports.approveAllPendingEmp = async (req, res) => {
  const tenantId = req.users && req.users.tenantId;
  let branchId = req.body?.branchId;
  const employeeIds = Array.isArray(req.body?.employeeIds)
    ? req.body.employeeIds.filter(Boolean)
    : [];

  if (!tenantId) {
    return Helper.response(false, "Tenant ID is required", {}, res, 400);
  }
  if (!branchId || branchId === "null") {
    return Helper.response(false, "Please select a branch", {}, res, 400);
  }
  if (!employeeIds.length) {
    return Helper.response(
      false,
      "Please select at least one employee to approve",
      {},
      res,
      400,
    );
  }

  try {
    const where = {
      tenantId,
      emp_status: "pending",
      id: { [Op.in]: employeeIds },
    };

    const pending = await empPersonal.findAll({ where });
    if (!pending.length) {
      return Helper.response(false, "No pending employees to approve", {}, res, 200);
    }

    const approved = [];
    const skipped = [];

    for (const emp of pending) {
      try {
        const mobile = emp.mobile;
        if (mobile) {
          const dup = await empPersonal.findOne({
            where: {
              tenantId,
              branchId,
              id: { [Op.ne]: emp.id },
              emp_status: "approved",
              mobile,
            },
            attributes: ["id", "empCode"],
            raw: true,
          });
          if (dup) {
            skipped.push({
              id: emp.id,
              name: `${emp.firstName || ""} ${emp.lastName || ""}`.trim(),
              reason: `Mobile already exists in branch${dup.empCode ? ` (${dup.empCode})` : ""}`,
            });
            continue;
          }
        }

        let empCode = emp.empCode;
        if (isBlankEmpCode(empCode)) {
          try {
            empCode = await generateNextEmpCode(tenantId, branchId);
          } catch (genErr) {
            skipped.push({
              id: emp.id,
              name: `${emp.firstName || ""} ${emp.lastName || ""}`.trim(),
              reason: genErr?.message || "Could not generate emp code",
            });
            continue;
          }
        }

        const oldEmp = toPlain(emp);
        await emp.update({
          emp_status: "approved",
          branchId,
          branchIds: [branchId],
          empCode,
          updatedBy: req.users && req.users.id,
          deviceId: Helper.getIpAddress(req),
        });

        try {
          await Helper.updateEmployeeBranchEverywhere({
            employeeId: emp.id,
            tenantId,
            newBranchId: branchId,
            updatedBy: req.users && req.users.id,
          });
        } catch (_) {
          /* optional cascade */
        }

        try {
          await assignInitialCasualLeave({
            employeeId: emp.id,
            tenantId,
            branchId,
            createdBy: req.users && req.users.id,
            joiningDate: emp.joiningDate,
          });
        } catch (leaveError) {
          console.error("Initial CL could not be assigned:", leaveError?.message || leaveError);
        }

        await writeAudit({
          req,
          actionType: "EMP_UPDATE",
          referenceId: emp.id,
          employeeId: emp.id,
          oldValue: oldEmp,
          newValue: toPlain(emp),
          remarks: "Bulk approved pending employee",
        });

        approved.push({
          id: emp.id,
          name: `${emp.firstName || ""} ${emp.lastName || ""}`.trim(),
          empCode,
        });
      } catch (rowErr) {
        skipped.push({
          id: emp.id,
          name: `${emp.firstName || ""} ${emp.lastName || ""}`.trim(),
          reason: rowErr?.message || "Failed to approve",
        });
      }
    }

    const msg =
      approved.length === 0
        ? "No employees were approved"
        : skipped.length
          ? `${approved.length} approved, ${skipped.length} skipped`
          : `${approved.length} employee(s) approved successfully`;

    return Helper.response(
      approved.length > 0,
      msg,
      { approved, skipped, branchId },
      res,
      200,
    );
  } catch (error) {
    console.error("approveAllPendingEmp error:", error);
    return Helper.response(
      false,
      error?.message || "Internal server error",
      {},
      res,
      500,
    );
  }
};

exports.AppemployeeList = async (req, res) => {
  // console.log("api called");

  const tenantId = req.users && req.users.tenantId;

  try {
    if (!tenantId) {
      return Helper.response(false, "TenantId is required!", {}, res, 200);
    }


    const employees = await empPersonal.findAll({
      where: {
        tenantId,
        emp_status: "pending",
      },
      order: [
        ["firstName", "ASC"],
        ["lastName", "ASC"],
      ],
      // attributes: ["id", "firstName", "lastName", "empCode"],
      // order: [["firstName", "ASC"]],
      raw: true,
    });

    

    return Helper.response(
      true,
      "Employee list Fetched Successfully!",
      employees,
      res,
      200,
    );
  } catch (error) {
    console.error("Error fetching employee list:", error);
    return Helper.response(false, "Internal server error", [], res, 500);
  }
};


exports.getStateDistrict = async (req, res) => {
  try {
    const { pin_code } = req.body;
    if (!pin_code) {
      return Helper.response(false, "Pin Code Is Required", {}, res, 400);
    }

    const data = await pin_code_master.findOne({
      where: {
        pin_code: pin_code,
      },
      attributes: [
        "id",
        "district_name",
        "state_name",
        "district_id",
        "state_id",
      ],
      raw: true,
    });

    if (!data) {
      return Helper.response(false, "No District Present", [], res, 200);
    }

    return Helper.response(true, "Data Found Successfully", data, res, 200);
  } catch (error) {
    console.error("Error adding District:", error);
    return Helper.response(
      false,
      error?.errors?.[0]?.message || "Internal Server Error",
      {},
      res,
      500,
    );
  }
};


exports.checkEmpByMobile = async (req, res) => {
  try {
    const { mobile } = req.body;
    const tenantId = req.users?.tenantId;
    const branchId = req.users?.branchId;

    if (!mobile || String(mobile).length !== 10) {
      return Helper.response(false, "Valid mobile required", {}, res, 200);
    }

    // Same branch, or a self-registration still pending approval (those have no branch yet)
    const emp = await empPersonal.findOne({
      where: {
        mobile,
        tenantId,
        ...NOT_REJECTED,
        [Op.and]: [{ [Op.or]: branchId ? [{ branchId }, { emp_status: "pending" }] : [{ emp_status: "pending" }] }],
      },
      // raw: true,  // optional
    });

    if (!emp) {
      return Helper.response(true, "New mobile", null, res, 200);
    }

    // pending → full data for autofill; approved → just status
    return Helper.response(true, "Mobile found", emp, res, 200);
  } catch (error) {
    return Helper.response(false, error?.message || "Server error", {}, res, 500);
  }
};
/**
 * Employee List "Assign Branches": set the branches a Director / Manager can access
 * (branchIds). `all: true` assigns every branch of the tenant. The home branch
 * (branchId) is always kept, so the employee stays in their branch's lists.
 */
exports.assignBranches = async (req, res) => {
  try {
    const tenantId = req.users && req.users.tenantId;
    const { employeeId, all } = req.body || {};
    if (!tenantId || !employeeId) {
      return Helper.response(false, "employeeId is required", [], res, 400);
    }
    const emp = await empPersonal.findOne({ where: { id: employeeId, tenantId } });
    if (!emp) return Helper.response(false, "Employee not found", [], res, 404);

    const Branch = require("../../models/branch");
    const tenantBranches = await Branch.findAll({ where: { tenantId }, attributes: ["id"], raw: true });
    const validIds = new Set(tenantBranches.map((b) => String(b.id)));
    const requested = all
      ? [...validIds]
      : Helper.normalizeBranchIds(req.body?.branchIds, null).filter((id) => validIds.has(id));

    const home = emp.branchId ? String(emp.branchId) : null;
    const branchIds = [...new Set([...(home ? [home] : []), ...requested])];
    if (!branchIds.length) {
      return Helper.response(false, "Select at least one branch", [], res, 400);
    }
    const branchError = multiBranchError(emp.role, branchIds);
    if (branchError) return Helper.response(false, branchError, [], res, 400);

    const oldEmp = toPlain(emp);
    await emp.update({ branchIds, updatedBy: req.users && req.users.id });
    await writeAudit({
      req,
      actionType: "EMP_UPDATE",
      referenceId: emp.id,
      employeeId: emp.id,
      oldValue: oldEmp,
      newValue: toPlain(emp),
      remarks: `Branches assigned (${branchIds.length})`,
    });
    return Helper.response(true, "Branches assigned", { id: emp.id, branchIds }, res, 200);
  } catch (error) {
    console.error("assignBranches", error);
    return Helper.response(false, error?.message || "Server error", [], res, 500);
  }
};
