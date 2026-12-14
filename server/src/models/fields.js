const mongoose = require("mongoose");

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const integer = (value) => finite(value) && Number.isInteger(value);
const coordinates = (value) => Array.isArray(value) && value.length === 2 &&
  finite(value[0]) && finite(value[1]) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
const dateString = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const timeString = (value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const text = (maxlength, required = false) => ({ type: String, trim: true, maxlength, required });
const count = (min, max, required = true) => ({ type: Number, required, min, max, validate: { validator: integer, message: "Must be an integer" } });
const amount = (required = true) => ({ type: Number, required, min: 0, validate: { validator: finite, message: "Must be finite" } });
const schemaOptions = { _id: false, strict: "throw" };
const locationSchema = new mongoose.Schema({
  id: text(200, true), name: text(200, true), region: text(200, true),
  coords: { type: [Number], required: true, default: undefined, validate: { validator: coordinates, message: "Use [longitude, latitude] within valid bounds" } },
}, schemaOptions);
const vehicleSchema = new mongoose.Schema({
  make: text(80, true), model: text(80, true), color: text(80, true),
  year: count(1886, 9999), plate: text(32, true), seats: count(1, 6),
}, schemaOptions);

// Query/bulk writes skip document-level invariants. Later API phases must
// explicitly design safe atomic seat mutations before enabling these paths.
function documentWritesOnly(schema) {
  for (const method of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "insertMany", "bulkWrite"]) {
    schema.pre(method, function rejectUnvalidatedWrite(next) {
      next(new Error("Use validated document save(); query and bulk writes are not enabled in Phase 2."));
    });
  }
  schema.pre("save", function enforceValidation(next, options) {
    // Normal saves already validate; explicitly disabled validation must not
    // bypass model invariants, even before future controllers are introduced.
    if (options?.validateBeforeSave === false) this.validate().then(() => next(), next);
    else next();
  });
}

module.exports = { finite, integer, coordinates, dateString, timeString, text, count, amount, locationSchema, vehicleSchema, schemaOptions, documentWritesOnly };