require("dotenv").config();

const env = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: (process.env.MONGODB_URI || "").trim(),
  nodeEnv: process.env.NODE_ENV || "development",
  clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:8080")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),
};

module.exports = env;
