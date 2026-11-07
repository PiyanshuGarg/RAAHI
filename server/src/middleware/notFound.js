const ApiError = require("../utils/ApiError");

/** 404 for any unmatched route. */
function notFound(req, _res, next) {
  next(new ApiError(404, `Not found: ${req.method} ${req.originalUrl}`));
}

module.exports = notFound;
