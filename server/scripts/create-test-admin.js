/**
 * DEVELOPMENT-ONLY test admin. Refuses to run when NODE_ENV=production.
 * Reads TEST_ADMIN_EMAIL, TEST_ADMIN_PASSWORD (optional TEST_ADMIN_NAME).
 * No credentials are hardcoded. Same validation and login path as a real admin.
 */
const mongoose = require("mongoose");

if ((process.env.NODE_ENV || "development") === "production") {
  console.error("✗ Test admin creation is disabled when NODE_ENV=production.");
  process.exit(1);
}

const { connectDB } = require("../src/config/db");
const env = require("../src/config/env");
const { ensureAdmin } = require("../src/services/adminBootstrap");

async function main() {
  if (env.nodeEnv === "production") throw new Error("Test admin creation is disabled in production.");
  const email = process.env.TEST_ADMIN_EMAIL || "";
  await connectDB();
  const result = await ensureAdmin({ email, password: process.env.TEST_ADMIN_PASSWORD || "", name: process.env.TEST_ADMIN_NAME || "RAAHI Test Admin" });
  console.log(`✓ Test admin ${result.status === "created" ? "created" : "already exists"} (${email.trim().toLowerCase()}). Development use only.`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(`✗ Test admin setup failed: ${err.message}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
