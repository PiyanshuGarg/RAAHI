require("dotenv").config();

const nodeEnv = process.env.NODE_ENV || "development";

const env = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: (process.env.MONGODB_URI || "").trim(),
  nodeEnv,
  clientOrigins: (process.env.CLIENT_ORIGIN || "http://localhost:8080")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean),

  // --- Authentication (Phase 3) ---
  // Required for any auth endpoint; missing secret => clear 500 config error.
  jwtSecret: (process.env.JWT_SECRET || "").trim(),
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN || "7d").trim(),
  authCookieName: "raahi_token",
  // Secure cookies only over HTTPS (production). Local dev stays http.
  cookieSecure: nodeEnv === "production",
  resetTokenTtlMin: Number(process.env.RESET_TOKEN_TTL_MIN) || 15,

  // --- Optional third-party providers (auth works without them) ---
  googleClientId: (process.env.GOOGLE_CLIENT_ID || "").trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || "").trim(),
  smtp: {
    host: (process.env.SMTP_HOST || "").trim(),
    port: Number(process.env.SMTP_PORT) || 587,
    user: (process.env.SMTP_USER || "").trim(),
    pass: (process.env.SMTP_PASS || "").trim(),
    from: (process.env.SMTP_FROM || "").trim(),
  },
  smsProvider: (process.env.SMS_PROVIDER || "").trim(), // e.g. "twilio" — not yet implemented
};

env.googleConfigured = Boolean(env.googleClientId && env.googleClientSecret);
env.smtpConfigured = Boolean(env.smtp.host && env.smtp.user && env.smtp.pass && env.smtp.from);
env.smsConfigured = Boolean(env.smsProvider);

module.exports = env;
