/**
 * Strip credentials from a MongoDB URI so it is safe to log.
 * mongodb://user:pass@host/db -> mongodb://***@host/db
 */
function sanitizeMongoUri(uri) {
  if (!uri) return "(not set)";
  return uri.replace(/(mongodb(?:\+srv)?:\/\/)[^@/]+@/i, "$1***@");
}

module.exports = { sanitizeMongoUri };
