require("../src/config/env");
const mongoose = require("mongoose");
const { connectDB } = require("../src/config/db");
const User = require("../src/models/User");
async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Test driver setup is disabled when NODE_ENV=production.");
  const email = (process.env.TEST_DRIVER_EMAIL || "").trim().toLowerCase();
  const password = process.env.TEST_DRIVER_PASSWORD || "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) throw new Error("Provide TEST_DRIVER_EMAIL and a 12–128 character TEST_DRIVER_PASSWORD with uppercase, lowercase and a number.");
  await connectDB();
  const existing = await User.findOne({ email });
  if (existing && existing.role !== "driver") throw new Error("This email belongs to another role. Use a separate test driver email.");
  if (!existing) await new User({ name: process.env.TEST_DRIVER_NAME || "RAAHI Test Driver", email, password, role: "driver" }).save();
  console.log("Test driver ready. Sign in normally, upload documents and request manual admin review. No verification was approved.");
}
main().catch(e => { console.error(e.message.startsWith("Test driver") || e.message.startsWith("Provide") || e.message.startsWith("This email") ? e.message : "Test driver setup failed. Check database access and configuration."); process.exitCode = 1; }).finally(() => mongoose.disconnect());