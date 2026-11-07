const express = require("express");
const mongoose = require("mongoose");

const router = express.Router();

const DB_STATES = ["disconnected", "connected", "connecting", "disconnecting"];

/** GET /api/health — liveness + database state. */
router.get("/health", (_req, res) => {
  const dbState = DB_STATES[mongoose.connection.readyState] || "unknown";
  res.status(200).json({
    success: true,
    status: "ok",
    service: "raahi-server",
    uptime: Math.round(process.uptime()),
    db: dbState,
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
