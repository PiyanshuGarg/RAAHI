/**
 * One-time admin bootstrap. Reads ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME
 * (optional ADMIN_PROMOTE_EXISTING=true) from server/.env or the shell.
 * Safe to re-run: an existing admin is left untouched. Never prints passwords
 * or the connection string.
 */
const mongoose = require("mongoose");
const { connectDB } = require("../src/config/db");
const { ensureAdmin } = require("../src/services/adminBootstrap");

async function main() {
  const input = {
    email: process.env.ADMIN_EMAIL || "",
    password: process.env.ADMIN_PASSWORD || "",
    name: process.env.ADMIN_NAME || "RAAHI Admin",
    promoteExisting: process.env.ADMIN_PROMOTE_EXISTING === "true",
  };
  await connectDB();
  const result = await ensureAdmin(input);
  const msg = { created: "Admin account created.", exists: "Admin account already exists — nothing changed.", promoted: "Existing account promoted to admin." }[result.status];
  console.log(`✓ ${msg} (${input.email.trim().toLowerCase()})`);
  console.log("Remove ADMIN_PASSWORD from your .env/shell now that setup is done.");
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(`✗ Admin setup failed: ${err.message}`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  });
