const mongoose = require("mongoose");
const env = require("./env");
const { sanitizeMongoUri } = require("../utils/sanitize");

mongoose.set("strictQuery", true);

/**
 * Connect to MongoDB. Throws a clear error when MONGODB_URI is missing or
 * the connection fails — the caller decides whether to exit.
 * Never logs credentials.
 */
async function connectDB() {
  if (!env.mongoUri) {
    throw new Error(
      "MONGODB_URI is not set. Copy server/.env.example to server/.env and provide a MongoDB connection string.",
    );
  }
  try {
    const conn = await mongoose.connect(env.mongoUri, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log(`MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (err) {
    // Re-throw with the sanitized target so the raw URI (with credentials)
    // from Mongoose's error message never reaches the logs.
    const safe = new Error(
      `MongoDB connection failed (${sanitizeMongoUri(env.mongoUri)}): ${err.message}`,
    );
    safe.cause = err;
    throw safe;
  }
}

module.exports = { connectDB };
