const mongoose = require("mongoose");
const { connectDB } = require("../src/config/db");
const Trip = require("../src/models/Trip");
const Location = require("../src/models/TripLocation");
const Incident = require("../src/models/EmergencyIncident");
async function main() {
  try {
    await connectDB();
    for (const model of [Trip, Location, Incident]) {
      await model.createIndexes();
      console.log(`${model.modelName}: ${(await model.collection.indexes()).map((i) => i.name).join(", ")}`);
    }
  } catch { console.error("Tracking index setup failed. Check database access and index conflicts; no existing indexes were dropped."); process.exitCode = 1; }
  finally { await mongoose.disconnect().catch(() => { process.exitCode = 1; }); }
}
main();
