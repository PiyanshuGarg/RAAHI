const express = require("express");
const cors = require("cors");
const env = require("./config/env");
const healthRoutes = require("./routes/health.routes");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");

const app = express();

app.use(express.json({ limit: "1mb" }));
app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin/no-origin tools (curl, server-to-server) and the
      // configured frontend origins only.
      if (!origin || env.clientOrigins.includes(origin)) return callback(null, true);
      return callback(new Error(`Origin not allowed by CORS: ${origin}`));
    },
    credentials: true,
  }),
);

app.use("/api", healthRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
