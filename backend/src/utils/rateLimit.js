// In-memory rate limiting for the sensitive POST endpoints
// (login, register, booking creation).
//
// Honest limitation, documented on purpose: the counters live in
// this process only. On Vercel each serverless instance has its own
// memory, so the effective limit is per instance, not global, and
// counters reset on cold start. That still slows down naive
// brute force / spam from one source; a global limit would need a
// shared store (Redis, database), which is out of this portfolio
// scope — no external service is added for it.
//
// Fixed window, one counter per key: simple to explain and test.
// The clock is injectable so unit tests never wait real minutes.

/** Default limits (per key, see app.js for which key each uses). */
export const DEFAULT_RATE_LIMITS = {
  // Login: 10 attempts / 15 min for one IP + e-mail pair (stops
  // password guessing on one account), plus 30 / 15 min per IP
  // whatever the e-mail (stops trying many accounts from one place).
  login: { limit: 10, windowMs: 15 * 60_000 },
  loginIp: { limit: 30, windowMs: 15 * 60_000 },
  // Register: 5 accounts / hour per IP.
  register: { limit: 5, windowMs: 60 * 60_000 },
  // Booking creation: 20 requests / hour per signed-in client
  // (per user, not per IP, so an agency office sharing one IP is
  // not punished for one client's behaviour).
  booking: { limit: 20, windowMs: 60 * 60_000 },
};

export class FixedWindowRateLimiter {
  constructor({ limit, windowMs, now = () => Date.now() }) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error("rate limiter: limit must be a positive integer");
    }
    if (!Number.isFinite(windowMs) || windowMs < 1) {
      throw new Error("rate limiter: windowMs must be positive");
    }
    this.limit = limit;
    this.windowMs = windowMs;
    this.now = now;
    this.buckets = new Map(); // key -> { count, resetAt }
  }

  /**
   * Count one attempt for `key`. Returns whether it is allowed,
   * how many attempts remain in the window, and when the window
   * resets (epoch ms + whole seconds to wait when refused).
   */
  hit(key) {
    const now = this.now();
    let bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + this.windowMs };
      this.buckets.set(key, bucket);
      this.prune(now);
    }
    bucket.count += 1;
    const allowed = bucket.count <= this.limit;
    return {
      allowed,
      limit: this.limit,
      remaining: Math.max(0, this.limit - bucket.count),
      resetAt: bucket.resetAt,
      retryAfterSeconds: allowed
        ? 0
        : Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  /** Drop expired buckets so the map cannot grow without bound. */
  prune(now = this.now()) {
    if (this.buckets.size < 1000) return;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }

  /** Forget one key, or everything (tests / manual reset). */
  reset(key) {
    if (key === undefined) this.buckets.clear();
    else this.buckets.delete(key);
  }
}

/** "dans 12 minutes" / "dans 45 secondes" for the French 429 body. */
export function retryHintFr(retryAfterSeconds) {
  if (retryAfterSeconds < 60) {
    return `Réessayez dans ${retryAfterSeconds} seconde${retryAfterSeconds > 1 ? "s" : ""}.`;
  }
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return `Réessayez dans ${minutes} minute${minutes > 1 ? "s" : ""}.`;
}

/**
 * Express middleware around a limiter. `keyFn(req)` decides what is
 * counted (IP, IP + e-mail, user id...). Sets RateLimit-* headers
 * on every answer and Retry-After + a French message on 429.
 * req.ip is Express's: with `trust proxy` set in app.js it is the
 * client address behind Vercel's proxy, not the proxy itself.
 */
export function createRateLimit({ limiter, keyFn, message }) {
  return (req, res, next) => {
    const result = limiter.hit(keyFn(req));
    res.set("RateLimit-Limit", String(result.limit));
    res.set("RateLimit-Remaining", String(result.remaining));
    res.set(
      "RateLimit-Reset",
      String(Math.max(0, Math.ceil((result.resetAt - Date.now()) / 1000))),
    );
    if (!result.allowed) {
      res.set("Retry-After", String(result.retryAfterSeconds));
      return res.status(429).json({
        error: `${message} ${retryHintFr(result.retryAfterSeconds)}`,
      });
    }
    return next();
  };
}

/** Client IP as a limiter key (never trust a body/header value). */
export function ipKey(req) {
  return req.ip || req.socket?.remoteAddress || "unknown";
}
