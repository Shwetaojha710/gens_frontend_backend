/**
 * Ensure SUPERADMIN system tenant + create an extra superadmin user
 * for the DB configured in .env (e.g. gens_new_production).
 *
 * Usage:
 *   node scripts/seed-superadmin.js
 *   node scripts/seed-superadmin.js --email=superadmin.prod@gens.in --password=SuperAdmin@2026 --name="Prod SuperAdmin"
 */
require("dotenv").config();
const cryptoJs = require("crypto-js");
const { v4: uuidv4 } = require("uuid");
const Tenant = require("../app/models/tenant");
const User = require("../app/models/users");

const SYSTEM_TENANT_CODE = "SUPERADMIN";

function hashPassword(password) {
  return cryptoJs.SHA256(password).toString();
}

function arg(name, fallback) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

async function main() {
  const email = String(
    arg("email", "superadmin.prod@gens.in"),
  )
    .trim()
    .toLowerCase();
  const password = String(arg("password", "SuperAdmin@2026")).trim();
  const name = String(arg("name", "Production SuperAdmin")).trim();

  console.log("DB:", process.env.DB_DATABASE);
  console.log("Host:", process.env.DB_HOST);

  let systemTenant = await Tenant.findOne({
    where: { companyCode: SYSTEM_TENANT_CODE },
  });

  if (!systemTenant) {
    systemTenant = await Tenant.create({
      id: uuidv4(),
      companyName: "Super Admin",
      companyCode: SYSTEM_TENANT_CODE,
      plan: "enterprise",
      status: "active",
    });
    console.log("Created SUPERADMIN tenant:", systemTenant.id);
  } else {
    if (systemTenant.status !== "active") {
      await systemTenant.update({ status: "active" });
    }
    console.log("SUPERADMIN tenant exists:", systemTenant.id);
  }

  const existing = await User.findOne({
    where: {
      email,
      tenantId: systemTenant.id,
      role: "superadmin",
    },
  });

  const hashed = hashPassword(password);

  if (existing) {
    await existing.update({
      name,
      password: hashed,
      status: "active",
      token: null,
    });
    console.log("Updated existing superadmin:", email);
  } else {
    const user = await User.create({
      tenantId: systemTenant.id,
      name,
      email,
      password: hashed,
      role: "superadmin",
      status: "active",
    });
    console.log("Created superadmin:", user.email, user.id);
  }

  const all = await User.findAll({
    where: { tenantId: systemTenant.id, role: "superadmin" },
    attributes: ["id", "name", "email", "status", "createdAt"],
    order: [["createdAt", "ASC"]],
    raw: true,
  });

  console.log("\nSuperadmin users on this DB:");
  console.table(all);
  console.log("\nLogin credentials (new/updated):");
  console.log("  Email   :", email);
  console.log("  Password:", password);
  console.log("  Role    : superadmin");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Failed:", err);
    process.exit(1);
  });
