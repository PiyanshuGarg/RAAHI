// Additive only: never syncIndexes/dropIndexes or modify existing collections.
const mongoose = require("mongoose");
const { connectDB } = require("../src/config/db");
const Verification = require("../src/models/DriverVerification");
const AuditLog = require("../src/models/AuditLog");
const Notification = require("../src/models/Notification");
const { BUCKET } = require("../src/services/verification");
async function main() {
  await connectDB();
  for (const model of [Verification, AuditLog, Notification]) {
    await model.createIndexes();
    const indexes = await model.collection.indexes();
    console.log(`${model.modelName}: ${indexes.map(i => i.name).join(", ")}`);
  }
  // GridFS's required indexes are normally created at first upload; doing this
  // once explicitly permits safe first-file binding inside transactions.
  const db = mongoose.connection.db;
  await db.collection(`${BUCKET}.files`).createIndex({ filename: 1, uploadDate: 1 });
  await db.collection(`${BUCKET}.chunks`).createIndex({ files_id: 1, n: 1 }, { unique: true });
  console.log("Private GridFS indexes ready. No existing indexes were dropped.");
}
main().catch(e => { console.error(`Verification index setup failed${e.code ? ` (code ${e.code})` : ""}. Check connectivity, database permissions and duplicate keys. No indexes were dropped.`); process.exitCode = 1; }).finally(() => mongoose.disconnect());