/**
 * One-time, additive index setup for Rating, RatingReport and the new
 * Notification/User usage. createIndexes() only — never syncIndexes(), never
 * drops or resets anything. Safe to re-run. Never prints credentials.
 */
const mongoose = require("mongoose");
const { connectDB } = require("../src/config/db");
const Rating = require("../src/models/Rating");
const RatingReport = require("../src/models/RatingReport");

async function ensure(Model) {
  const planned = Model.schema.indexes().map(([keys]) => keys);
  console.log(`Ensuring ${planned.length} index(es) on "${Model.collection.collectionName}"…`);
  await Model.createIndexes();
  const existing = await Model.collection.indexes();
  for (const keys of planned) {
    const match = existing.find((i) => JSON.stringify(i.key) === JSON.stringify(keys));
    if (!match) throw new Error(`Index ${JSON.stringify(keys)} was not found after creation.`);
    console.log(`  ✓ ${match.name}  ${JSON.stringify(match.key)}${match.unique ? "  (unique)" : ""}`);
  }
}

async function main() {
  await connectDB();
  await ensure(Rating);
  await ensure(RatingReport);
  console.log("Rating indexes are in place.");
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error(`Index creation failed: ${err.message}`);
    if (err.code === 11000) console.error("Duplicate reviews exist for one booking; resolve them before creating the unique index.");
    process.exitCode = 1;
    await mongoose.disconnect().catch(() => {});
  });
