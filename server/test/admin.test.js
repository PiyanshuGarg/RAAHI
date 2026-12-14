const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const mongoose = require("mongoose");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-admin-suite-only";
process.env.CLIENT_ORIGIN = "http://localhost:8080";

const app = require("../src/app");
const User = require("../src/models/User");
const { ensureAdmin } = require("../src/services/adminBootstrap");

let mongod, server, base;
const ORIGIN = { Origin: "http://localhost:8080" };
const post = (p, body, headers = {}) => fetch(`${base}${p}`, { method: "POST", headers: { "Content-Type": "application/json", ...ORIGIN, ...headers }, body: JSON.stringify(body) });
const get = (p, headers = {}) => fetch(`${base}${p}`, { headers: { ...ORIGIN, ...headers } });
const cookieOf = (res) => (res.headers.get("set-cookie") || "").split(";")[0];
const ADMIN = { email: "root@raahi.test", password: "AdminPassw0rd!", name: "Root Admin" };

before(async () => {
  mongod = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongod.getUri("raahi-admin-test"));
  await require("../src/models/AuditLog").createCollection();
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  await mongoose.disconnect();
  await mongod.stop();
});

async function signIn(email, password, p = "/api/auth/login") {
  const res = await post(p, { email, password });
  return { res, cookie: cookieOf(res) };
}

test("public signup cannot create an admin, even when role=admin is sent", async () => {
  const res = await post("/api/auth/register", { name: "Sneaky", email: "sneaky@example.com", password: "Str0ngPass", role: "admin" });
  assert.equal(res.status, 201);
  const u = await User.findOne({ email: "sneaky@example.com" });
  assert.equal(u.role, "passenger");
});

test("bootstrap creates one admin and is idempotent", async () => {
  assert.equal((await ensureAdmin(ADMIN)).status, "created");
  assert.equal((await ensureAdmin(ADMIN)).status, "exists");
  assert.equal(await User.countDocuments({ email: ADMIN.email }), 1);
});

test("bootstrap rejects weak passwords and refuses to silently promote existing users", async () => {
  await assert.rejects(ensureAdmin({ ...ADMIN, email: "weak@raahi.test", password: "short" }), /12–128/);
  await assert.rejects(ensureAdmin({ ...ADMIN, email: "sneaky@example.com" }), /already exists as "passenger"/);
  assert.equal((await User.findOne({ email: "sneaky@example.com" })).role, "passenger");
});

test("admin login rejects non-admins with the same generic error", async () => {
  const { res } = await signIn("sneaky@example.com", "Str0ngPass", "/api/auth/admin/login");
  assert.equal(res.status, 401);
  assert.equal(res.headers.get("set-cookie"), null);
  const bad = await signIn(ADMIN.email, "WrongPassw0rd!", "/api/auth/admin/login");
  assert.equal(bad.res.status, 401);
});

test("unauthenticated requests to admin APIs get 401", async () => {
  assert.equal((await get("/api/admin/stats")).status, 401);
});

test("passenger and driver cannot access admin APIs", async () => {
  const p = await signIn("sneaky@example.com", "Str0ngPass");
  for (const ep of ["/api/admin/stats", "/api/admin/users", "/api/admin/rides", "/api/admin/bookings"]) {
    assert.equal((await get(ep, { Cookie: p.cookie })).status, 403, ep);
  }
  const d = new User({ name: "Driver", email: "driver@example.com", password: "Str0ngPass", role: "driver" });
  await d.save();
  const dc = await signIn("driver@example.com", "Str0ngPass");
  assert.equal((await get("/api/admin/stats", { Cookie: dc.cookie })).status, 403);
});

test("admin can sign in and read real statistics and lists", async () => {
  const { res, cookie } = await signIn(ADMIN.email, ADMIN.password, "/api/auth/admin/login");
  assert.equal(res.status, 200);
  const stats = await (await get("/api/admin/stats", { Cookie: cookie })).json();
  assert.equal(stats.stats.totalUsers, 3);
  assert.equal(stats.stats.passengers, 1);
  assert.equal(stats.stats.drivers, 1);
  assert.equal(stats.stats.admins, 1);
  assert.equal(stats.stats.totalRides, 0);
  assert.equal(stats.stats.verifications.available, true);
  assert.equal(stats.stats.verifications.pending, 0);
  const users = await (await get("/api/admin/users?role=driver", { Cookie: cookie })).json();
  assert.equal(users.total, 1);
  assert.equal(users.items[0].email, "driver@example.com");
  assert.equal(JSON.stringify(users).includes("scrypt$"), false, "password hashes never leak");
  const search = await (await get("/api/admin/users?q=sneak", { Cookie: cookie })).json();
  assert.equal(search.total, 1);
});

test("admin role is re-read from the database on every request", async () => {
  const { cookie } = await signIn(ADMIN.email, ADMIN.password, "/api/auth/admin/login");
  const admin = await User.findOne({ email: ADMIN.email });
  admin.role = "passenger"; await admin.save();
  assert.equal((await get("/api/admin/stats", { Cookie: cookie })).status, 403);
  admin.role = "admin"; await admin.save();
});

test("admin mutations without an allowed Origin are blocked (CSRF)", async () => {
  const res = await fetch(`${base}/api/auth/admin/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: JSON.stringify({ email: ADMIN.email, password: ADMIN.password }) });
  assert.equal(res.status, 403);
});

test("test-admin script refuses to run in production", () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, "../scripts/create-test-admin.js")], {
    env: { ...process.env, NODE_ENV: "production", MONGODB_URI: "", TEST_ADMIN_EMAIL: "t@raahi.test", TEST_ADMIN_PASSWORD: "TestPassw0rd!!" },
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /disabled when NODE_ENV=production/);
});
