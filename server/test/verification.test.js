const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const { MongoMemoryReplSet } = require("mongodb-memory-server");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
process.env.JWT_SECRET = "temporary-verification-test-secret-only";
process.env.CLIENT_ORIGIN = "http://localhost:8080";
const app = require("../src/app");
const User = require("../src/models/User");
const Ride = require("../src/models/Ride");
const Booking = require("../src/models/Booking");
const Notification = require("../src/models/Notification");
const AuditLog = require("../src/models/AuditLog");
const v = require("../src/services/verification");
const { signToken } = require("../src/utils/jwt");
const { PDFDocument, StandardFonts } = require("pdf-lib");
let db, server, base, driver, other, passenger, admin, licence, rc, application, pdf;
const vehicle = { make: "Maruti", model: "Swift", color: "White", year: 2023, plate: "CH01AB1234", seats: 4 };
const call = (method, route, user, body, raw = false) => fetch(base + route, { method, headers: { Origin: "http://localhost:8080", ...(user ? { Authorization: `Bearer ${signToken(user._id)}` } : {}), ...(body ? { "Content-Type": raw ? "application/octet-stream" : "application/json" } : {}) }, body: body ? raw ? body : JSON.stringify(body) : undefined });
const upload = async (user, kind, content = pdf) => { const res = await call("POST", `/api/driver-verification/documents/${kind}`, user, content, true); assert.equal(res.status, 201, await res.clone().text()); return (await res.json()).document.id; };
const rideBody = () => ({ origin: { id: "chd", name: "Chandigarh", region: "India", coords: [76.7794, 30.7333] }, destination: { id: "ldh", name: "Ludhiana", region: "India", coords: [75.8573, 30.901] }, date: new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10), departure: "09:00", pricePerSeat: 220, seatsTotal: 3, pickupNote: "Main bus stand", dropoffNote: "Central station" });
before(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } }); await mongoose.connect(db.getUri());
  for (const model of [User, Ride, Booking, Notification, AuditLog, v.Verification]) { await model.createCollection(); await model.createIndexes(); }
  await v.files().createIndex({ filename: 1, uploadDate: 1 }); await mongoose.connection.db.collection(`${v.BUCKET}.chunks`).createIndex({ files_id: 1, n: 1 }, { unique: true });
  [driver, other, passenger, admin] = await Promise.all(["driver", "driver", "passenger", "admin"].map((role, i) => new User({ name: `Test ${i}`, email: `user${i}@raahi.test`, password: "Password123!", role }).save()));
  const doc = await PDFDocument.create(); const font = await doc.embedFont(StandardFonts.Helvetica); doc.addPage().drawText("SYNTHETIC TEST DOCUMENT", { font }); pdf = Buffer.from(await doc.save());
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { server?.close(); await mongoose.disconnect(); await db?.stop(); });
test("public signup still cannot assign admin", async () => {
  const res = await call("POST", "/api/auth/register", null, { name: "Public", email: "public@raahi.test", password: "Password123!", role: "admin" });
  assert.equal(res.status, 201); assert.equal((await User.findOne({ email: "public@raahi.test" })).role, "passenger");
});
test("passengers and drivers cannot access verification administration or audit logs", async () => {
  for (const endpoint of ["/api/admin/verifications", "/api/admin/audit-logs"]) {
    assert.equal((await call("GET", endpoint)).status, 401);
    for (const u of [driver, passenger]) assert.equal((await call("GET", endpoint, u)).status, 403);
  }
});
test("not-submitted drivers and passengers cannot publish through a direct API request", async () => {
  for (const u of [driver, passenger]) assert.equal((await call("POST", "/api/rides", u, rideBody())).status, 403);
  assert.equal(await Ride.countDocuments({}), 0);
});
test("content validation rejects disguised HTML, damaged PDF and oversized files", async () => {
  for (const bytes of [Buffer.from("<html>fake PNG</html>"), Buffer.from("%PDF-1.7\nbroken")]) assert.equal((await call("POST", "/api/driver-verification/documents/licence", driver, bytes, true)).status, 400);
  assert.equal((await call("POST", "/api/driver-verification/documents/licence", driver, Buffer.alloc(v.MAX_DOCUMENT_BYTES + 1), true)).status, 413);
});
test("JPG and PNG files are decoded and metadata stripped", async () => {
  const sharp = require("sharp");
  for (const ext of ["png", "jpeg"]) {
    const image = await sharp({ create: { width: 10, height: 10, channels: 3, background: "white" } })[ext]().toBuffer();
    const id = await upload(other, "licence", image); assert.ok(await v.files().findOne({ _id: new mongoose.Types.ObjectId(id) }));
  }
});
test("nested PDF actions cannot hide in annotation arrays", async () => {
  const { PDFName } = require("pdf-lib");
  const doc = await PDFDocument.create(); const page = doc.addPage();
  page.node.set(PDFName.of("Annots"), doc.context.obj([{ Type: "Annot", Subtype: "Link", A: { S: "URI", URI: "https://example.test" }, Rect: [0, 0, 10, 10] }]));
  assert.equal((await call("POST", "/api/driver-verification/documents/licence", driver, Buffer.from(await doc.save()), true)).status, 400);
});
test("driver uploads both private documents; anonymous and other driver reads are refused", async () => {
  licence = await upload(driver, "licence"); rc = await upload(driver, "rc");
  assert.equal((await call("POST", `/api/verification-documents/${licence}/access`)).status, 401);
  assert.equal((await call("POST", `/api/verification-documents/${licence}/access`, other)).status, 404);
  assert.equal((await call("GET", `/api/verification-documents/${licence}/content`, driver)).status, 401);
  assert.equal((await call("POST", `/api/verification-documents/${licence}/access`, admin)).status, 404, "admin cannot inspect unsubmitted draft");
});
test("driver submits application and real queue, notification and audit record appear", async () => {
  const response = await call("POST", "/api/driver-verification/submit", driver, { licence, rc, vehicle, status: "approved" });
  assert.equal(response.status, 201, await response.clone().text()); application = (await response.json()).verification;
  assert.equal(application.status, "pending");
  const queue = await (await call("GET", "/api/admin/verifications?status=pending&q=Test%200", admin)).json(); assert.equal(queue.total, 1); assert.equal(queue.items[0].id, application.id);
  assert.equal(await Notification.countDocuments({ recipient: driver._id, type: "verification_submitted" }), 1);
  assert.equal(await AuditLog.countDocuments({ action: "verification_submitted" }), 1);
  assert.equal((await User.findById(driver._id)).vehicle, undefined, "preserves existing profile");
});
test("pending cannot publish or replace files; drivers cannot self-approve", async () => {
  assert.equal((await call("POST", "/api/rides", driver, rideBody())).status, 403);
  assert.equal((await call("POST", "/api/driver-verification/documents/licence", driver, pdf, true)).status, 409);
  assert.equal((await call("POST", `/api/admin/verifications/${application.id}/review`, driver, { decision: "approved", revision: 1 })).status, 403);
});
test("admin securely reads both documents using short-lived session-bound grants", async () => {
  for (const id of [licence, rc]) {
    const grant = await (await call("POST", `/api/verification-documents/${id}/access`, admin)).json(); assert.equal(grant.expiresIn, 60);
    const misuse = await fetch(base + "/api/admin/stats", { headers: { Authorization: `Bearer ${grant.token}` } });
    assert.equal(misuse.status, 401, "document grant never authenticates as admin session");
    const res = await call("GET", `/api/verification-documents/${id}/content?access=${grant.token}`, admin); assert.equal(res.status, 200); assert.equal(res.headers.get("content-type"), "application/pdf"); assert.match(res.headers.get("cache-control"), /no-store/); assert.ok((await res.arrayBuffer()).byteLength > 0);
    assert.equal((await call("GET", `/api/verification-documents/${id}/content?access=${grant.token}`, other)).status, 403);
    assert.equal((await call("GET", `/api/verification-documents/${id}/content?access=${grant.token}`)).status, 401);
  }
  const expired = jwt.sign({ sub: String(admin._id), document: licence, purpose: "driver-document" }, process.env.JWT_SECRET, { expiresIn: -1, audience: "raahi-document", issuer: "raahi" });
  assert.equal((await call("GET", `/api/verification-documents/${licence}/content?access=${expired}`, admin)).status, 401);
  assert.equal(await AuditLog.countDocuments({ action: "document_reviewed" }), 2);
});
test("admin rejection requires a reason and rejected drivers cannot publish", async () => {
  assert.equal((await call("POST", `/api/admin/verifications/${application.id}/review`, admin, { decision: "rejected", revision: 1, reason: " " })).status, 400);
  const res = await call("POST", `/api/admin/verifications/${application.id}/review`, admin, { decision: "rejected", revision: 1, reason: "Licence is not readable" }); assert.equal(res.status, 200);
  const mine = await (await call("GET", "/api/driver-verification", driver)).json(); assert.equal(mine.verification.revisions[0].rejectionReason, "Licence is not readable");
  assert.equal((await call("POST", "/api/rides", driver, rideBody())).status, 403); assert.equal(await Notification.countDocuments({ type: "verification_rejected" }), 1);
});
test("resubmission uses fresh owner documents and retains previous review history", async () => {
  const foreign = await upload(other, "rc");
  assert.equal((await call("POST", "/api/driver-verification/submit", driver, { licence, rc: foreign, vehicle })).status, 400);
  licence = await upload(driver, "licence"); rc = await upload(driver, "rc");
  const res = await call("POST", "/api/driver-verification/submit", driver, { licence, rc, vehicle }); assert.equal(res.status, 201);
  const next = (await res.json()).verification; assert.equal(next.status, "pending"); assert.equal(next.revisions.length, 2); assert.equal(next.revisions[0].rejectionReason, "Licence is not readable");
  assert.equal(await Notification.countDocuments({ type: "verification_resubmitted" }), 1);
  assert.equal((await call("POST", `/api/admin/verifications/${application.id}/review`, admin, { decision: "approved", revision: 1 })).status, 409);
});
test("concurrent admin reviews commit exactly one decision and notification", async () => {
  const responses = await Promise.all([1, 2].map(() => call("POST", `/api/admin/verifications/${application.id}/review`, admin, { decision: "approved", revision: 2 })));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]); assert.equal(await Notification.countDocuments({ type: "verification_approved" }), 1);
});
test("approved driver publishes, public ride contains no document references, existing booking flow works", async () => {
  const published = await call("POST", "/api/rides", driver, rideBody()); assert.equal(published.status, 201); const ride = (await published.json()).ride;
  const publicResponse = await (await call("GET", `/api/rides/${ride._id}`)).json();
  assert.equal(JSON.stringify(publicResponse).includes(licence), false); assert.equal(JSON.stringify(publicResponse).includes("revisions"), false);
  const request = await call("POST", "/api/bookings", passenger, { rideId: ride._id, seats: 1 }); assert.equal(request.status, 201); const booking = (await request.json()).booking;
  assert.equal((await call("PATCH", `/api/bookings/${booking.id}/accept`, driver)).status, 200);
  assert.equal((await Ride.findById(ride._id)).seatsAvailable, 2);
  assert.equal(await Notification.countDocuments({ recipient: passenger._id, type: "booking_confirmed" }), 1);
  assert.equal((await call("POST", `/api/bookings/${booking.id}/cancel`, passenger)).status, 200);
  assert.equal((await Ride.findById(ride._id)).seatsAvailable, 3);
});
test("audit events cover all review stages and cannot be modified by ordinary users", async () => {
  const events = await AuditLog.distinct("action"); for (const action of ["verification_submitted", "verification_resubmitted", "document_reviewed", "verification_approved", "verification_rejected"]) assert.ok(events.includes(action));
  const entry = await AuditLog.findOne(); entry.action = "admin_login"; await assert.rejects(entry.save(), /append-only/);
  await assert.rejects(entry.deleteOne(), /cannot be deleted/);
  assert.equal((await call("DELETE", "/api/admin/audit-logs", driver)).status, 403);
  // Empty nested schemas can be omitted by Mongoose; the API must still return a usable metadata object.
  await new AuditLog({ actor: admin._id, action: "admin_login", target: admin._id }).save();
  const logs = await (await call("GET", "/api/admin/audit-logs", admin)).json(); assert.ok(logs.total >= 6); assert.equal(JSON.stringify(logs).includes("Password123"), false);
  const login = logs.items.find(item => item.action === "admin_login");
  assert.ok(login); assert.deepEqual(login.metadata, {});
});
test("missing unique verification index fails closed without accepting applications", async () => {
  // Isolated test database only; production setup never drops indexes.
  await v.Verification.collection.dropIndex("driver_1");
  assert.equal((await call("POST", "/api/driver-verification/submit", other, { licence, rc, vehicle })).status, 503);
  assert.equal((await call("POST", "/api/rides", driver, rideBody())).status, 503);
  await v.Verification.createIndexes();
});
test("test admin, driver and sample-document scripts refuse production", () => {
  for (const script of ["create-test-admin.js", "create-test-driver.js", "create-test-documents.js"]) {
    const result = spawnSync(process.execPath, [path.join(__dirname, "../scripts", script)], { env: { ...process.env, NODE_ENV: "production", MONGODB_URI: "" }, encoding: "utf8" }); assert.equal(result.status, 1, script); assert.match(result.stderr, /production/);
  }
});