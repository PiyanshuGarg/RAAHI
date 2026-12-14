/**
 * One-time, additive index setup for the Notification collection.
 * Uses createIndexes() (never syncIndexes()), so existing indexes — on this
 * or any other collection — are never dropped or modified. Safe to re-run:
 * indexes that already exist with the same definition are left untouched.
 * Never prints the connection string or credentials.
 */
const mongoose = require("mongoose");
const { connectDB } = require("../src/config/db");
const Notification = require("../src/models/Notification");

async function main() {
  await connectDB();
  const planned = Notification.schema.indexes().map(([keys, opts]) => ({ keys, unique: Boolean(opts?.unique) }));
  console.log(`Ensuring ${planned.length} index(es) on "${Notification.collection.collectionName}"…`);

  await Notification.createIndexes();

  const existing = await Notification.collection.indexes();
  for (const p of planned) {
    const match = existing.find((i) => JSON.stringify(i.key) === JSON.stringify(p.keys));
    if (!match) throw new Error(`Index ${JSON.stringify(p.keys)} was not found after creation.`);
    console.log(`  ✓ ${match.name}  ${JSON.stringify(match.key)}${match.unique ? "  (unique)" : ""}`);
  }
  console.log("Notification indexes are in place.");
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    // connectDB already sanitizes connection errors; never log the raw URI.
    console.error(`Index creation failed: ${err.message}`);
    if (err.code === 11000) console.error("Duplicate dedupeKey values exist; resolve them before creating the unique index.");
    process.exitCode = 1;
    await mongoose.disconnect().catch(() => {});
  });
