const http = require("http");
const app = require("./app");
const realtime = require("./services/realtime");
const env = require("./config/env");
const { connectDB } = require("./config/db");

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }

  // Socket.IO shares the Express HTTP server (same port, same session cookie).
  const server = http.createServer(app);
  realtime.init(server);
  server.listen(env.port, () => {
    console.log(`RAAHI API listening on http://localhost:${env.port} (${env.nodeEnv})`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received — shutting down`);
    realtime.close().finally(() => server.close(() => process.exit(0)));
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

start();
