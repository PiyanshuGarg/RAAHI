const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const env = require("./config/env");
const healthRoutes = require("./routes/health.routes");
const authRoutes = require("./routes/auth.routes");
const rideRoutes = require("./routes/rides.routes");
const bookingRoutes = require("./routes/bookings.routes");
const notificationRoutes = require("./routes/notifications.routes");
const adminRoutes = require("./routes/admin.routes");
const verificationRoutes = require("./routes/verification.routes");
const ratingRoutes = require("./routes/ratings.routes");
const conversationRoutes = require("./routes/conversations.routes");
const conversationReportAdminRoutes = require("./routes/conversationReports.admin.routes");
const trackingRoutes = require("./routes/tracking.routes");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");
const csrfOriginCheck = require("./middleware/csrfOrigin");
const ApiError = require("./utils/ApiError");
const requireDatabase = require("./middleware/requireDatabase");

const app = express();

// Signature verification must receive untouched bytes, before JSON and cookie CSRF middleware.
const payments = require("./routes/payments.routes");
app.post("/api/payments/webhook", express.raw({ type: "application/json", limit: "256kb" }), requireDatabase, payments.webhook);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin/no-origin tools (curl, server-to-server) and the
      // configured frontend origins only.
      if (!origin || env.clientOrigins.includes(origin)) return callback(null, true);
      return callback(new ApiError(403, "Request origin is not allowed."));
    },
    credentials: true,
  }),
);

app.use("/api", csrfOriginCheck);
app.use("/api", healthRoutes);
// Fail fast with a clear 503 when MongoDB is disconnected, instead of letting
// Mongoose buffer the request until the browser gives up.
app.use(["/api/payments", "/api/auth", "/api/rides", "/api/bookings", "/api/notifications", "/api/ratings", "/api/conversations", "/api/trips", "/api/admin", "/api/driver-verification", "/api/verification-documents"], requireDatabase);
app.use("/api/driver-verification", verificationRoutes.driver);
app.use("/api/verification-documents", verificationRoutes.documents);
app.use("/api/admin", verificationRoutes.admin);
app.use("/api/auth", authRoutes);
app.use("/api/rides", rideRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/ratings", ratingRoutes.public);
app.use("/api/admin", ratingRoutes.admin);
app.use("/api/conversations", conversationRoutes);
app.use("/api/admin", conversationReportAdminRoutes);
app.use("/api/admin", trackingRoutes.admin);
app.use("/api/trips", trackingRoutes.router);
app.use("/api/payments", payments.router);
app.use("/api/admin", payments.admin);
app.use("/api/admin", adminRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
