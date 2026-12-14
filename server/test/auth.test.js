const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { MongoMemoryServer } = require("mongodb-memory-server");
const mongoose = require("mongoose");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-auth-suite-only";
process.env.CLIENT_ORIGIN = "http://localhost:8080";

const app = require("../src/app");
const User = require("../src/models/User");

let mongod;
let server;
let base;
const ORIGIN = { Origin: "http://localhost:8080" };

const post = (path, body, headers = {}) =>
  fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
const get = (path, headers = {}) => fetch(`${base}${path}`, { headers: { ...ORIGIN, ...headers } });
const cookieOf = (res) => (res.headers.get("set-cookie") || "").split(";")[0];

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri("raahi-auth-test"));
  await new Promise((resolve) => {
    server = app.listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  await mongod.stop();
});

const VALID = { name: "Test Passenger", email: "passenger@example.com", password: "Str0ngPass" };

test("register: valid signup creates account, sets HttpOnly cookie, forces passenger role", async () => {
  const res = await post("/api/auth/register", { ...VALID, role: "driver" }); // role in body must be ignored
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.user.email, VALID.email);
  assert.equal(body.user.role, "passenger"); // never self-assigned privileged role
  assert.equal(body.user.password, undefined); // hash never returned
  const cookie = res.headers.get("set-cookie") || "";
  assert.match(cookie, /raahi_token=/);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
});

test("register: duplicate email rejected with 409", async () => {
  const res = await post("/api/auth/register", VALID);
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.success, false);
});

test("register: invalid email, weak password and missing fields rejected with field errors", async () => {
  const bad = await post("/api/auth/register", { name: "X", email: "not-an-email", password: "short" });
  assert.equal(bad.status, 400);
  const body = await bad.json();
  assert.equal(body.success, false);
  assert.ok(body.errors.email);
  assert.ok(body.errors.password);
  assert.ok(body.errors.name);
});

test("register: password is stored as a scrypt hash, never plaintext", async () => {
  const user = await User.findOne({ email: VALID.email }).select("+password");
  assert.match(user.password, /^scrypt\$16384\$8\$1\$/);
  assert.ok(!user.password.includes("Str0ngPass"));
  assert.equal(user.verifyPassword("Str0ngPass"), true);
  assert.equal(user.verifyPassword("wrong-password"), false);
});

test("login: correct credentials succeed and return a session", async () => {
  const res = await post("/api/auth/login", { email: VALID.email, password: VALID.password });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.user.email, VALID.email);
  assert.match(res.headers.get("set-cookie") || "", /raahi_token=/);
});

test("login: wrong password and unknown email return the same generic 401", async () => {
  const wrong = await post("/api/auth/login", { email: VALID.email, password: "WrongPass1" });
  const unknown = await post("/api/auth/login", { email: "nobody@example.com", password: "WrongPass1" });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal((await wrong.json()).message, (await unknown.json()).message);
});

test("login: empty form rejected with 400", async () => {
  const res = await post("/api/auth/login", { email: "", password: "" });
  assert.equal(res.status, 400);
});

test("session: /me returns the user with a valid cookie and 401 without one", async () => {
  const login = await post("/api/auth/login", { email: VALID.email, password: VALID.password });
  const cookie = cookieOf(login);

  const me = await get("/api/auth/me", { Cookie: cookie });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, VALID.email);

  const anon = await get("/api/auth/me");
  assert.equal(anon.status, 401);
});

test("session: expired/invalid token is rejected", async () => {
  const jwt = require("jsonwebtoken");
  const expired = jwt.sign({ sub: new mongoose.Types.ObjectId() }, process.env.JWT_SECRET, { expiresIn: "-1s" });
  const res = await get("/api/auth/me", { Cookie: `raahi_token=${expired}` });
  assert.equal(res.status, 401);
  const garbage = await get("/api/auth/me", { Cookie: "raahi_token=not-a-token" });
  assert.equal(garbage.status, 401);
});

test("logout: clears the session cookie", async () => {
  const login = await post("/api/auth/login", { email: VALID.email, password: VALID.password });
  const cookie = cookieOf(login);
  const res = await post("/api/auth/logout", {}, { Cookie: cookie });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("set-cookie") || "", /raahi_token=;/);
});

test("csrf: cookie-authenticated POST from a foreign origin is rejected", async () => {
  const login = await post("/api/auth/login", { email: VALID.email, password: VALID.password });
  const cookie = cookieOf(login);
  const res = await fetch(`${base}/api/auth/logout`, {
    method: "POST",
    headers: { Origin: "https://evil.example", Cookie: cookie },
  });
  assert.equal(res.status, 403);
});

test("rate limiting: auth endpoints carry RateLimit headers", async () => {
  const res = await post("/api/auth/login", { email: VALID.email, password: VALID.password });
  assert.ok(res.headers.get("ratelimit-limit") || res.headers.get("ratelimit"), "expected RateLimit headers");
});

test("forgot-password: without SMTP configured it fails honestly (no fake success)", async () => {
  const res = await post("/api/auth/forgot-password", { email: VALID.email });
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.match(body.message, /not configured/i);
  // and no reset token was stored
  const user = await User.findOne({ email: VALID.email }).select("+passwordReset");
  assert.equal(user.passwordReset, undefined);
});

test("reset-password: invalid or unknown token rejected; password policy enforced", async () => {
  const bad = await post("/api/auth/reset-password", { token: "deadbeef", password: "Str0ngPass" });
  assert.equal(bad.status, 400);
  const weak = await post("/api/auth/reset-password", { token: "deadbeef", password: "short" });
  assert.equal(weak.status, 400);
});

test("reset-password: a valid single-use token updates the password and signs in", async () => {
  // Simulate what forgot-password would store once SMTP is configured.
  const { createHash } = require("node:crypto");
  const token = "test-reset-token-123";
  const user = await User.findOne({ email: VALID.email }).select("+passwordReset");
  user.passwordReset = {
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
  };
  await user.save();

  const res = await post("/api/auth/reset-password", { token, password: "N3wPassword" });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("set-cookie") || "", /raahi_token=/);

  // Token is single-use now.
  const again = await post("/api/auth/reset-password", { token, password: "An0therPass" });
  assert.equal(again.status, 400);

  // Old password fails, new password works.
  const oldLogin = await post("/api/auth/login", { email: VALID.email, password: VALID.password });
  assert.equal(oldLogin.status, 401);
  const newLogin = await post("/api/auth/login", { email: VALID.email, password: "N3wPassword" });
  assert.equal(newLogin.status, 200);
});

test("providers: reports email on, optional providers off when unconfigured", async () => {
  const res = await get("/api/auth/providers");
  assert.equal(res.status, 200);
  const { providers } = await res.json();
  assert.equal(providers.email, true);
  assert.equal(providers.google, false);
  assert.equal(providers.phone, false);
  assert.equal(providers.passwordResetEmail, false);
});

test("google: unconfigured returns an honest 503, never a fake login", async () => {
  const res = await post("/api/auth/google", { idToken: "whatever" });
  assert.equal(res.status, 503);
});
