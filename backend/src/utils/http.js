// Small helpers shared by every route.
//
// ApiError carries an HTTP status and a message that is safe to show
// to the user (in French). Anything else that throws becomes a generic
// 500 in app.js: stack traces and SQL details never reach the browser.

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Wrap an async route handler so rejected promises reach Express. */
export function asyncHandler(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
